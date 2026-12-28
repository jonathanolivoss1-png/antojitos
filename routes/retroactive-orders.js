'use strict';

const { Router } = require('express');
const { createHash } = require('node:crypto');
const pg = require('../postgres');
const db = require('../database/db');
const staff = require('./meseros');

const router = Router();
const clock = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit'
});
const fields = ['retro_actor', 'retro_role', 'retro_name', 'retro_key', 'retro_fingerprint'];
let migration;

function migrate() {
  if (!migration) migration = (async () => {
    const index = 'CREATE UNIQUE INDEX IF NOT EXISTS retro_order_key ON pedidos_archivados(retro_key)';
    if (pg) {
      await pg.query('ALTER TABLE pedidos_archivados ' +
        fields.map(name => 'ADD COLUMN IF NOT EXISTS ' + name + ' TEXT').join(', ') + '; ' + index);
    } else {
      db.transaction(() => {
        const columns = db.pragma('table_info(pedidos_archivados)');
        for (const name of fields) {
          if (!columns.some(column => column.name === name)) {
            db.exec('ALTER TABLE pedidos_archivados ADD COLUMN ' + name + ' TEXT');
          }
        }
        db.exec(index);
      }).immediate();
    }
  })().catch(error => { migration = null; throw error; });
  return migration;
}

function auth(req, res, next) {
  if (req.session?.user) {
    const user = req.session.user;
    req.retroActor = { id: String(user.id ?? 'admin'), name: String(user.usuario ?? 'Administración'), role: 'admin' };
    return next();
  }
  return staff.requireWaiter(req, res, error => {
    if (error) return next(error);
    const user = req.session.mesero;
    req.retroActor = { id: String(user.id), name: String(user.nombre ?? user.usuario), role: 'personal' };
    return next();
  });
}

function validate(body, now = new Date()) {
  const { date, requestId, tipoEntrega, items } = body ?? {};
  if (typeof date !== 'string' || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date) ||
      date.startsWith('0000') || date >= clock.format(now)) throw Error('Selecciona una fecha anterior válida.');
  const timestamp = new Date(date + 'T12:00:00Z');
  if (!Number.isFinite(+timestamp) || timestamp.toISOString().slice(0, 10) !== date) {
    throw Error('Selecciona una fecha anterior válida.');
  }
  if (typeof requestId !== 'string' || !/^[a-zA-Z0-9-]{16,80}$/.test(requestId)) throw Error('Solicitud inválida.');
  if (!['Comer aquí', 'Para llevar'].includes(tipoEntrega)) throw Error('Selecciona el tipo de pedido.');
  if (!Array.isArray(items) || !items.length || items.length > 80) throw Error('Agrega entre 1 y 80 renglones.');
  let cents = 0;
  const clean = items.map(item => {
    if (!item || !Number.isInteger(item.qty) || item.qty < 1 || item.qty > 99 ||
        typeof item.unitPrice !== 'string' || !/^\d{1,7}(?:\.\d{1,2})?$/.test(item.unitPrice) ||
        typeof item.productId !== 'string' || !item.productId || item.productId.length > 80 ||
        typeof item.optionId !== 'string' || !item.optionId || item.optionId.length > 80) {
      throw Error('Revisa los productos, cantidades y precios.');
    }
    const [whole, fraction = ''] = item.unitPrice.split('.');
    const unitCents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    cents += unitCents * item.qty;
    return { productId: item.productId, optionId: item.optionId, qty: item.qty,
      choice: String(item.choice ?? '').slice(0, 80), extraChoice: String(item.extraChoice ?? '').slice(0, 80),
      notes: String(item.notes ?? '').slice(0, 160), unitCents,
      kind: item.productId.startsWith('promo::') ? 'promotion' : 'product' };
  });
  if (cents > 999999999999) throw Error('El total supera el importe permitido.');
  return { date, timestamp: timestamp.toISOString(), tipoEntrega, requestId, items: clean, total: (cents / 100).toFixed(2) };
}

const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const existing = 'SELECT id, fecha, folio_dia, total, retro_fingerprint FROM pedidos_archivados WHERE retro_key = ?';
const counter = `
  INSERT INTO pedidos_folios_diarios(fecha, ultimo_numero)
  VALUES (?, 0) ON CONFLICT (fecha) DO NOTHING`;
const allocate = `
  UPDATE pedidos_folios_diarios SET ultimo_numero = GREATEST(ultimo_numero,
    COALESCE((SELECT MAX(folio_dia) FROM pedidos WHERE fecha_folio = ?), 0),
    COALESCE((SELECT MAX(folio_dia) FROM pedidos_archivados WHERE fecha_folio = ?), 0)) + 1
  WHERE fecha = ? RETURNING ultimo_numero`;
const insert = `
  INSERT INTO pedidos_archivados(fecha, fecha_original, cliente_token, cliente,
    tipo_entrega, productos, subtotal, total, envio, estado, creado_en, fecha_folio, folio_dia,
    retro_actor, retro_role, retro_name, retro_key, retro_fingerprint)
  VALUES (?, ?, '', 'Venta histórica', ?, ?, ?, ?, 0, 'Entregado', ?, ?, ?, ?, ?, ?, ?, ?)
  RETURNING id, fecha, folio_dia, total`;
const closed = "SELECT valor FROM configuracion WHERE clave = 'retroactive_closed_dates_v1'";

function checkClosed(row, date) {
  if (!row) return;
  const dates = typeof row.valor === 'string' ? JSON.parse(row.valor) : row.valor;
  if (!Array.isArray(dates) || dates.includes(date)) {
    throw Object.assign(new Error('La fecha tiene un cierre protegido.'), { status: 409 });
  }
}

function replay(row, fingerprint) {
  if (row?.retro_fingerprint !== fingerprint) {
    throw Object.assign(new Error('Esta solicitud ya se utilizó con otros datos.'), { status: 409 });
  }
  return row;
}

async function save(actor, input, products, key, fingerprint) {
  const date = input.date;
  const args = folio => [date, input.timestamp, input.tipoEntrega, JSON.stringify(products),
    input.total, input.total, new Date().toISOString(), date, folio, actor.id, actor.role, actor.name, key, fingerprint];
  if (!pg) {
    return db.transaction(() => {
      const prior = db.prepare(existing).get(key);
      if (prior) return replay(prior, fingerprint);
      checkClosed(db.prepare(closed).get(), date);
      db.prepare(counter).run(date);
      const { ultimo_numero } = db.prepare(allocate.replace('GREATEST', 'MAX')).get(date, date, date);
      return db.prepare(insert).get(...args(ultimo_numero));
    }).immediate();
  }

  const client = await pg.connect();
  let seq;
  const query = (sql, params) => {
    seq = 0;
    return client.query(sql.replace(/\?/g, () => '$' + ++seq), params);
  };
  try {
    await client.query('BEGIN');
    // Serialize replays of the same key, including requests with a different date.
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [key]);
    const prior = (await query(existing, [key])).rows[0];
    let row;
    if (prior) row = replay(prior, fingerprint);
    else {
      checkClosed((await client.query(closed)).rows[0], date);
      await query(counter, [date]);
      const { ultimo_numero } = (await query(allocate, [date, date, date])).rows[0];
      row = (await query(insert, args(ultimo_numero))).rows[0];
    }
    await client.query('COMMIT');
    return row;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

router.get('/', auth, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const [products, promotions] = await Promise.all([
      staff.readConfigJson('site_products_v1'), staff.readConfigJson('site_promotions_v1')
    ]);
    res.json({ today: clock.format(new Date()), products: products ?? [], promotions: promotions ?? [] });
  } catch (error) { next(error); }
});

router.post('/', auth, async (req, res, next) => {
  let input;
  try { input = validate(req.body); }
  catch (error) { return res.status(400).json({ message: error.message }); }
  try {
    await migrate();
    const actor = req.retroActor;
    const key = hash(['retroactive', actor.role, actor.id, input.requestId]);
    const fingerprint = hash(input);
    const prior = pg ? (await pg.query(existing.replace('?', '$1'), [key])).rows[0] : db.prepare(existing).get(key);
    let row;
    if (prior) row = replay(prior, fingerprint);
    else {
      let products;
      try {
        products = await staff.resolveOrderItems(input.items, true);
      } catch (error) { return res.status(400).json({ message: error.message }); }
      products.forEach((product, index) => { product.price = input.items[index].unitCents / 100; });
      row = await save(actor, input, products, key, fingerprint);
    }
    return res.json({ ok: true, id: row.id, date: input.date, folio: row.folio_dia, total: row.total });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    return next(error);
  }
});

module.exports = { router, migrate, validate };
