'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('Ventas archivadas, folio global, precios, fechas y sesiones en SQLite', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'anafres-retro-'));
  const secret = randomUUID();
  const child = spawn(process.execPath, ['-e', `
    const net = require('node:net');
    const listen = net.Server.prototype.listen;
    net.Server.prototype.listen = function () {
      return listen.call(this, 0, '127.0.0.1', () => console.log('READY', this.address().port));
    };
    require(process.argv[1]);
  `, path.resolve(__dirname, '../server.js')], {
    cwd: folder, env: { ...process.env, DATABASE_URL: '', RENDER: 'false', NODE_ENV: 'test',
      DB_FILE: path.join(folder, 'local.db'), ADMIN_PASSWORD: secret, SESSION_SECRET: secret }
  });
  t.after(() => child.kill());
  child.stderr.pipe(process.stderr);
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Arranque incompleto')), 15000);
    child.once('exit', () => { clearTimeout(timer); reject(Error('Servidor detenido')); });
    child.stdout.on('data', chunk => {
      const match = /READY (\d+)/.exec(chunk.toString());
      if (match) { clearTimeout(timer); resolve(match[1]); }
    });
  });
  function session() {
    let cookie = '';
    return async (url, body, status = 200, method = body ? 'POST' : 'GET') => {
      const response = await fetch('http://127.0.0.1:' + port + '/api' + url, {
        method, headers: { cookie, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body)
      });
      if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
      const data = await response.json();
      assert.equal(response.status, status, JSON.stringify(data));
      return data;
    };
  }
  const admin = session(), employee = session(), anonymous = session();
  const endpoint = '/retroactive-orders';
  const body = date => ({ date, requestId: randomUUID(), tipoEntrega: 'Comer aquí',
    items: [{ productId: 'pozole', optionId: 'maciza', qty: 3, unitPrice: '12.37' }] });
  await anonymous(endpoint, body('2020-01-01'), 401);
  await admin('/login', { usuario: 'admin', password: secret });
  await admin('/meseros/admin/users', { usuario: 'stafftest', nombre: 'Prueba', pin: '546782' }, 201);
  await employee('/meseros/login', { usuario: 'stafftest', pin: '546782' });
  const catalog = await employee(endpoint);
  const today = catalog.today;
  const ago = n => new Date(Date.parse(today + 'T12:00:00Z') - n * 86400000).toISOString().slice(0, 10);
  const before = await admin('/pedidos/day?date=' + today);
  for (const day of [ago(1), ago(7), ago(60), '2001-02-03']) {
    const payload = body(day);
    const values = await Promise.all([employee(endpoint, payload), employee(endpoint, payload), admin(endpoint, body(day))]);
    assert.equal(values[0].id, values[1].id);
    assert.notEqual(values[0].folio, values[2].folio);
    assert.equal(Number(values[0].total), 37.11);
    const list = await admin('/pedidos/day?date=' + day);
    assert.equal(list.pedidos.length, 2);
    assert(list.pedidos.every(p => p.archivado && p.retroactivo && p.fechaVenta === day && p.estado === 'Entregado'));
  }
  for (const day of ['2001-02-29', today, '9999-12-31']) await employee(endpoint, body(day), 400);
  const malicious = body(ago(1));
  malicious.items[0].unitPrice = '-1';
  await employee(endpoint, malicious, 400);
  assert.deepEqual((await admin('/pedidos/day?date=' + today)).pedidos, before.pedidos);
  const after = await employee(endpoint);
  assert.deepEqual(after.products, catalog.products);
  await admin('/pedidos/day?date=' + ago(1), null, 409, 'DELETE');
});
