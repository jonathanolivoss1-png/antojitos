const pool = require('../postgres');

async function transaction(action, file, manual = false) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE calculadora_calculos IN SHARE ROW EXCLUSIVE MODE');
    await migrate(client, file, manual);
    const result = await action(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function history(client) {
  const { rows } = await client.query(`
    SELECT c.*, COALESCE((
      SELECT json_agg(p ORDER BY p.id)
      FROM calculadora_productos p WHERE p.calculo_id = c.id
    ), '[]') AS productos
    FROM calculadora_calculos c ORDER BY c.id DESC`);
  return rows.map(row => ({
    ...row,
    productos: row.productos.map((p, i) => ({
      id: i + 1, nombre: p.nombre, cantidad: p.cantidad,
      costoUnitario: p.costo_unitario, precioVentaUnitario: p.precio_venta_unitario,
      costoTotal: p.costo_total, ventaTotal: p.venta_total,
      gananciaEstimada: p.ganancia_estimada, margenGanancia: p.margen_ganancia
    }))
  }));
}

async function remove(client, id) {
  await client.query('DELETE FROM calculadora_productos WHERE calculo_id = $1', [id]);
  const result = await client.query('DELETE FROM calculadora_calculos WHERE id = $1', [id]);
  return result.rowCount;
}

async function insert(client, c, editing = false) {
  await client.query(`INSERT INTO calculadora_calculos
    (id, fecha, origen, cantidad_disponible, tipo_cantidad, cantidad_productos,
     costo_total, venta_total, ganancia_estimada, margen_ganancia, saldo_restante)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
    ${editing ? `ON CONFLICT (id) DO UPDATE SET
      origen = EXCLUDED.origen, cantidad_disponible = EXCLUDED.cantidad_disponible,
      tipo_cantidad = EXCLUDED.tipo_cantidad, cantidad_productos = EXCLUDED.cantidad_productos,
      costo_total = EXCLUDED.costo_total, venta_total = EXCLUDED.venta_total,
      ganancia_estimada = EXCLUDED.ganancia_estimada, margen_ganancia = EXCLUDED.margen_ganancia,
      saldo_restante = EXCLUDED.saldo_restante` : ''}`,
    [c.id, c.fecha, c.origen, c.cantidadDisponible, c.tipoCantidad, c.cantidadProductos,
      c.costoTotal, c.ventaTotal, c.gananciaEstimada, c.margenGanancia, c.saldoRestante]);
  for (const p of c.productos) {
    await client.query(`INSERT INTO calculadora_productos
      (calculo_id, nombre, cantidad, costo_unitario, precio_venta_unitario,
       costo_total, venta_total, ganancia_estimada, margen_ganancia)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [c.id, p.nombre, p.cantidad, p.costoUnitario, p.precioVentaUnitario,
        p.costoTotal, p.ventaTotal, p.gananciaEstimada, p.margenGanancia]);
  }
}

function save(build, id) {
  return transaction(async client => {
    await syncSequence(client, 'calculadora_productos');
    let record;
    if (id) {
      const { rows } = await client.query('SELECT fecha FROM calculadora_calculos WHERE id = $1', [id]);
      if (!rows.length) return null;
      record = build(id, rows[0].fecha);
      await client.query('DELETE FROM calculadora_productos WHERE calculo_id = $1', [id]);
    } else {
      await syncSequence(client, 'calculadora_calculos');
      const { rows } = await client.query(
        "SELECT nextval(pg_get_serial_sequence('calculadora_calculos', 'id')) AS id");
      const next = Number(rows[0].id);
      if (!Number.isSafeInteger(next)) throw new Error('ID de cálculo fuera de rango');
      record = build(next);
    }
    await insert(client, record, Boolean(id));
    return record;
  });
}

module.exports = { history: () => transaction(history), save, deleteById: id => transaction(client => remove(client, id)) };

// SQLite solo se abre cuando se proporciona una copia explícita.
function sqliteHistory(file) {
  const Database = require('better-sqlite3');
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const config = db.prepare('SELECT valor FROM configuracion WHERE clave = ?').get('calculator_history_v1');
    if (config) return JSON.parse(config.valor);
    const products = db.prepare('SELECT * FROM calculadora_productos WHERE calculo_id = ? ORDER BY id');
    return db.prepare('SELECT * FROM calculadora_calculos').all()
      .map(row => ({ ...row, productos: products.all(row.id) }));
  } finally {
    db.close();
  }
}

function camelCase(row) {
  return Object.fromEntries(Object.entries(row).map(([key, value]) =>
    [key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase()), value]));
}

// Bajo el bloqueo de la transacción, avanzar sin reutilizar IDs ni retroceder.
async function syncSequence(client, table) {
  await client.query(`
    WITH bounds AS (
      SELECT pg_get_serial_sequence($1, 'id')::regclass AS seq, MAX(id) AS highest
      FROM ${table}
    )
    SELECT setval(seq, highest, true) FROM bounds
    WHERE highest > COALESCE(pg_sequence_last_value(seq), 0)`, [table]);
}

async function migrate(client, file, manual) {
  const pgMarker = 'calculator_tables_pg_v1';
  const sqliteMarker = 'calculator_tables_sqlite_v1';
  const legacyMarker = 'calculator_tables_migrated_v1';
  const historyKey = 'calculator_history_v1';
  const { rows } = await client.query(
    'SELECT clave, valor FROM configuracion WHERE clave = ANY($1::text[]) FOR UPDATE',
    [[pgMarker, sqliteMarker, legacyMarker, historyKey]]);
  const config = new Map(rows.map(row => [row.clave, row.valor]));
  const sources = [];
  const markers = [];
  if (config.has(historyKey) && !config.has(pgMarker) && !config.has(legacyMarker)) {
    const value = config.get(historyKey);
    sources.push(typeof value === 'string' ? JSON.parse(value) : value);
    markers.push(pgMarker);
  }
  if (file && !config.has(sqliteMarker) && !config.has(legacyMarker)) {
    sources.push(sqliteHistory(file));
    markers.push(sqliteMarker);
  }
  if (!sources.length) {
    if (manual) {
      await syncSequence(client, 'calculadora_calculos');
      await syncSequence(client, 'calculadora_productos');
    }
    return;
  }

  const existing = new Map();
  function register(raw) {
    const c = camelCase(raw);
    c.productos = c.productos.map(camelCase);
    if (!Number.isSafeInteger(Number(c.id)) || Number(c.id) <= 0 || !c.fecha) {
      throw new Error('Registro de calculadora inválido');
    }
    const signature = JSON.stringify([new Date(c.fecha).toISOString(), c.origen,
      Number(c.cantidadDisponible), c.tipoCantidad, Number(c.cantidadProductos),
      Number(c.costoTotal), Number(c.ventaTotal), Number(c.gananciaEstimada),
      Number(c.margenGanancia), Number(c.saldoRestante),
      c.productos.map(p => [p.nombre, Number(p.cantidad), Number(p.costoUnitario),
        Number(p.precioVentaUnitario), Number(p.costoTotal), Number(p.ventaTotal),
        Number(p.gananciaEstimada), Number(p.margenGanancia)])]);
    const id = Number(c.id);
    if (existing.has(id)) {
      if (existing.get(id) !== signature) throw new Error('Conflicto en cálculo ' + id);
      return null;
    }
    if ([...existing.values()].includes(signature)) throw new Error('Posible duplicado ' + id);
    existing.set(id, signature);
    return c;
  }
  for (const row of await history(client)) register(row);
  await syncSequence(client, 'calculadora_productos');
  for (const source of sources) {
    if (!Array.isArray(source)) throw new Error('Historial inválido');
    for (const raw of source) {
      const record = register(raw);
      if (record) await insert(client, record);
    }
  }
  await syncSequence(client, 'calculadora_calculos');
  await syncSequence(client, 'calculadora_productos');
  for (const marker of markers) {
    await client.query("INSERT INTO configuracion (clave, valor) VALUES ($1, 'true'::jsonb)", [marker]);
  }
}

if (require.main === module) {
  if (!pool) throw new Error('Se requiere DATABASE_URL');
  transaction(() => {}, process.argv[2], true).catch(error => {
    console.error(error);
    process.exitCode = 1;
  }).finally(() => pool.end());
}
