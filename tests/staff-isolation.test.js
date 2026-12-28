'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

function client(base) {
  let cookie = '';
  return async (url, data, method = data ? 'POST' : 'GET', status = 200, headers = {}) => {
    const response = await fetch(base + '/api' + url, {
      method, headers: { cookie, 'Content-Type': 'application/json', ...headers },
      body: data ? JSON.stringify(data) : undefined
    });
    if (response.headers.has('set-cookie')) {
      cookie = response.headers.get('set-cookie').split(';')[0];
    }
    const json = await response.json();
    assert.equal(response.status, status, method + ' ' + url.split('?')[0] + ': ' + (json.message || response.status));
    return json;
  };
}

async function exercise(base, password) {
  const admin = client(base);
  const kitchen = client(base);
  const employees = [client(base), client(base)];
  await admin('/login', { usuario: 'admin', password });
  const suffix = randomUUID().slice(0, 7);
  const users = [];
  for (const [i, name] of ['A', 'B', 'K'].entries()) {
    const role = i === 2 ? 'cocina' : 'meseros';
    const data = { nombre: 'Prueba ' + name, usuario: name + suffix, pin: '573821' };
    await admin('/' + role + '/admin/users', data, 'POST', 201);
    const login = await (employees[i] || kitchen)('/' + role + '/login', data);
    if (i < 2) users.push(login.mesero);
  }
  const [a, b] = employees;
  const orders = '/meseros/orders';
  const commonId = randomUUID();
  const payload = qty => ({
    requestId: commonId, tipoEntrega: 'Comer aquí',
    items: [{ productId: 'pozole', optionId: 'maciza', qty }],
    personal_uid: users[1].uid, propietario: users[1].id
  });
  const created = await Promise.all(employees.map((user, i) =>
    user(orders, payload(i + 1), 'POST', 201)));
  const [first, second] = created.map(r => r.pedido);
  assert.notEqual(first.id, second.id);
  assert(first.folio && second.folio && first.folio !== second.folio);
  assert.notEqual(first.total, second.total);
  for (const [i, actor] of employees.entries()) {
    const own = created[i].pedido;
    const other = created[1 - i].pedido;
    const list = await actor(orders + '/history?personal_uid=' + users[1 - i].uid);
    assert.deepEqual(list.pedidos.map(o => o.id), [own.id]);
    await actor(orders + '/history/' + other.id, null, 'GET', 404);
    await actor('/pedidos/' + other.id, null, 'GET', 401);
    await actor(orders, payload(i + 1), 'POST', 401, { 'X-Staff-Context': users[1 - i].uid });
    const replay = await actor(orders, payload(i + 1), 'POST', 201);
    assert(replay.duplicate);
    assert.equal(replay.pedido.id, own.id);
  }
  const day = await admin('/pedidos');
  const board = await kitchen('/cocina/orders');
  for (const order of [first, second]) {
    assert(day.pedidos.some(row => row.id === order.id && row.personalNombre));
    assert(board.pedidos.some(row => row.id === order.id && row.personalNombre));
  }
  const token = day.pedidos.find(row => row.id === first.id).clienteToken;
  assert.equal((await a('/pedidos/public?clienteToken=' + token)).pedidos.length, 0);
  const mine = (await a(orders + '/correctable')).pedidos;
  assert.deepEqual(mine.map(row => row.id), [first.id]);
  const change = { ...payload(3), motivo: 'Cantidad de prueba', revision: mine[0].revision };
  const correction = orders + '/' + first.id + '/correction';
  await b(correction, change, 'PUT', 404);
  await a(correction, change, 'PUT');
  await a(correction, change, 'PUT', 409);
  await kitchen('/cocina/orders/' + first.id + '/preparation', { estado: 'Preparando' }, 'PUT');
  assert.equal((await a(orders)).pedidos[0].preparacion, 'Preparando');
  assert.deepEqual((await b(orders)).pedidos.map(o => o.id), [second.id]);
  const access = '/meseros/admin/users/' + users[0].id;
  await admin(access, { nombre: 'Renombrado A' }, 'PUT');
  assert.equal((await a(orders)).pedidos[0].id, first.id);
  await admin(access, { activo: false }, 'PUT');
  await a(orders, payload(1), 'POST', 401);
  await admin(access, { activo: true }, 'PUT');
  return { users, first, second, admin, kitchen, a, b };
}

module.exports = { exercise, client };

if (!process.env.STAFF_EXTERNAL_HARNESS) test('Personal A/B aislado en SQLite temporal', async t => {
  const root = path.resolve(__dirname, '..');
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'anafres-staff-'));
  const password = randomUUID();
  const server = spawn(process.execPath, ['-e', `
    const net = require('node:net');
    const listen = net.Server.prototype.listen;
    net.Server.prototype.listen = function () {
      return listen.call(this, 0, '127.0.0.1', () => console.log('READY', this.address().port));
    };
    require(process.argv[1]);
  `, path.join(root, 'server.js')], {
    cwd, env: { ...process.env, DATABASE_URL: '', NODE_ENV: 'test', RENDER: 'false',
      DB_FILE: path.join(cwd, 'test.db'), SESSION_SECRET: randomUUID(), ADMIN_PASSWORD: password }
  });
  t.after(() => server.kill());
  server.stderr.pipe(process.stderr);
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Arranque incompleto')), 15000);
    server.once('exit', () => { clearTimeout(timer); reject(new Error('El servidor terminó')); });
    server.stdout.on('data', chunk => {
      const ready = /READY (\d+)/.exec(chunk.toString());
      if (ready) { clearTimeout(timer); resolve(ready[1]); }
    });
  });
  await exercise('http://127.0.0.1:' + port, password);
});
