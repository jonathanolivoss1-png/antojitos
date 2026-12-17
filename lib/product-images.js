const sharp = require('sharp');
const { createHash } = require('node:crypto');
const pool = require('../postgres');
const db = require('../database/db');

const prefix = '/api/admin/product-images/';
const maxBytes = 250 * 1024;
const budget = 8 * 1024 * 1024;
const ddl = `CREATE TABLE IF NOT EXISTS productos_imagenes (
  producto_id TEXT PRIMARY KEY NOT NULL,
  version TEXT UNIQUE NOT NULL,
  contenido BYTEA NOT NULL CHECK (length(contenido) BETWEEN 1 AND 256000)
)`;
const upsert = `INSERT INTO productos_imagenes (producto_id, version, contenido)
  VALUES (?, ?, ?) ON CONFLICT(producto_id) DO UPDATE SET
  version = excluded.version, contenido = excluded.contenido`;
const version = (id, bytes) => createHash('sha256').update(id).update('\0').update(bytes).digest('hex');

class InvalidImage extends Error {}
function check(ok) {
  if (!ok) throw new InvalidImage('Imagen de producto inválida o demasiado grande');
}

let active = 0;
async function processImage(bytes, restoring = false) {
  check(Buffer.isBuffer(bytes) && bytes.length && bytes.length <= budget);
  // Descartar otros formatos antes de invocar cualquier decodificador.
  const header = bytes.toString('hex', 0, 12);
  check(header.startsWith('ffd8ff') || header.startsWith('89504e470d0a1a0a') ||
    (header.startsWith('52494646') && header.endsWith('57454250')));
  check(active < 2);
  active++;
  try {
    const image = sharp(bytes, { limitInputPixels: 25000000, failOn: 'warning' }).timeout({ seconds: 10 });
    const { format, width, height, pages } = await image.metadata();
    check(['jpeg', 'png', 'webp'].includes(format) && (!pages || pages === 1));
    check(width <= 8192 && height <= 8192);
    if (restoring) {
      check(format === 'webp' && Math.max(width, height) <= 1200 && bytes.length <= maxBytes);
      await image.raw().toBuffer();
      return bytes;
    }
    image.rotate().resize(1200, 1200, { fit: 'inside', withoutEnlargement: true });
    for (const quality of [82, 65, 45, 30]) {
      const output = await image.webp({ quality, effort: 3 }).toBuffer();
      if (output.length <= maxBytes) return output;
    }
    throw new InvalidImage();
  } catch {
    throw new InvalidImage('Imagen de producto inválida o demasiado grande');
  } finally {
    active--;
  }
}

function validUrl(url) {
  if (!url) return true;
  if (!/^https?:\/\//i.test(url) || /[\s"'<>\\`]/.test(url)) return false;
  try {
    const parsed = new URL(url);
    return !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

function reconcile(products, rows, pending) {
  const remaining = new Map(rows.map(row => [row.producto_id, row]));
  let total = 0;
  for (const p of products) {
    const current = remaining.get(p.id);
    if (pending.has(p.id)) {
      total += pending.get(p.id).length;
    } else if (p.image.startsWith(prefix)) {
      check(current && p.image === prefix + current.version);
      total += Number(current.size);
    } else {
      check(validUrl(p.image));
      continue;
    }
    remaining.delete(p.id);
  }
  check(total <= budget);
  return [...remaining.keys()];
}

async function save(key, products, raw) {
  check(Array.isArray(raw) && raw.length === products.length);
  const ids = new Set();
  const pending = new Map();
  for (const [i, p] of products.entries()) {
    check(p.id === raw[i].id && /^[a-zA-Z0-9_-]{1,90}$/.test(p.id) && !ids.has(p.id));
    ids.add(p.id);
    check(typeof raw[i].image === 'string' && raw[i].image.trim() === p.image);
    if (raw[i].photo === undefined) continue;
    const data = raw[i].photo;
    check(typeof data === 'string' && data.length <= 350000 && pending.size < 32);
    const bytes = Buffer.from(data, 'base64');
    check(bytes.toString('base64') === data && bytes.length <= maxBytes);
    const output = await processImage(bytes);
    pending.set(p.id, output);
    p.image = prefix + version(p.id, output);
  }
  const select = 'SELECT producto_id, version, length(contenido) AS size FROM productos_imagenes';
  const config = `INSERT INTO configuracion (clave, valor) VALUES (?, ?)
    ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor`;
  const payload = JSON.stringify(products);
  if (!pool) {
    return db.transaction(() => {
      db.exec(ddl);
      for (const id of reconcile(products, db.prepare(select).all(), pending)) {
        db.prepare('DELETE FROM productos_imagenes WHERE producto_id = ?').run(id);
      }
      for (const [id, bytes] of pending) db.prepare(upsert).run(id, version(id, bytes), bytes);
      db.prepare(config).run(key, payload);
    })();
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(ddl);
    await client.query('LOCK TABLE productos_imagenes IN SHARE ROW EXCLUSIVE MODE');
    const removed = reconcile(products, (await client.query(select)).rows, pending);
    await client.query('DELETE FROM productos_imagenes WHERE producto_id = ANY($1::text[])', [removed]);
    for (const [id, bytes] of pending) {
      await client.query(upsert.replace('?, ?, ?', '$1, $2, $3'), [id, version(id, bytes), bytes]);
    }
    await client.query(config.replace('?, ?', '$1, $2::jsonb'), [key, payload]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function read(req, res) {
  const token = req.params.version;
  if (!/^[a-f0-9]{64}$/.test(token)) return res.sendStatus(404);
  const sql = 'SELECT contenido FROM productos_imagenes WHERE version = ';
  try {
    const row = pool ? (await pool.query(sql + '$1', [token])).rows[0]
      : db.prepare(sql + '?').get(token);
    if (!row) return res.sendStatus(404);
    return res.set({
      'Content-Type': 'image/webp', 'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=86400, immutable', ETag: '"' + token + '"'
    }).send(row.contenido);
  } catch {
    return res.sendStatus(404);
  }
}

async function validateBackup(data) {
  const items = data.configuracion.find(row => row.clave === 'site_products_v1')?.valor ?? [];
  const products = typeof items === 'string' ? JSON.parse(items) : items;
  const rows = data.productos_imagenes || [];
  check(Array.isArray(products) && Array.isArray(rows));
  const refs = new Map();
  for (const p of products) {
    if (p.image?.startsWith(prefix)) refs.set(p.id, p.image);
    else check(validUrl(p.image));
  }
  let total = 0;
  for (const row of rows) {
    check(typeof row.contenido === 'string' && row.contenido.length <= 350000);
    check(typeof row.producto_id === 'string' && /^[a-zA-Z0-9_-]{1,90}$/.test(row.producto_id));
    const bytes = Buffer.from(row.contenido, 'base64');
    total += bytes.length;
    check(total <= budget && refs.get(row.producto_id) === prefix + row.version);
    check(version(row.producto_id, bytes) === row.version);
    await processImage(bytes, true);
    refs.delete(row.producto_id);
  }
  check(!refs.size);
}

module.exports = { save, read, processImage, validateBackup, ddl, InvalidImage };
