'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root =
  path.resolve(__dirname, '..');

function read(relativePath) {
  return fs.readFileSync(
    path.join(root, relativePath),
    'utf8'
  );
}

function includes(
  text,
  value,
  message
) {
  assert.ok(
    text.includes(value),
    message
  );
}

const server =
  read('server.js');

const kitchenRoute =
  read('routes/cocina.js');

const idempotency =
  read(
    'middleware/idempotencia-pedidos.js'
  );

const kitchenClient =
  read('public/cocina/cocina.js');

const kitchenHtml =
  read('public/cocina/index.html');

const adminKitchen =
  read('public/admin/cocina-admin.js');

includes(
  server,
  "app.use('/api/cocina', cocinaRoutes)",
  'Cocina debe estar montada en /api/cocina'
);

includes(
  server,
  "createOrderIdempotency",
  'El servidor debe cargar la protección contra duplicados'
);

const publicProtection =
  server.indexOf(
    "app.use('/api/pedidos', publicOrderIdempotency)"
  );

const publicOrders =
  server.indexOf(
    "app.use('/api/pedidos', pedidosRoutes)"
  );

assert.ok(
  publicProtection >= 0 &&
  publicOrders >= 0 &&
  publicProtection < publicOrders,
  'La protección pública debe ejecutarse antes de pedidosRoutes'
);

const personalProtection =
  server.indexOf(
    "app.use('/api/meseros/orders', personalOrderIdempotency)"
  );

const personalOrders =
  server.indexOf(
    "app.use('/api/meseros', meserosRoutes)"
  );

assert.ok(
  personalProtection >= 0 &&
  personalOrders >= 0 &&
  personalProtection < personalOrders,
  'La protección de Personal debe ejecutarse antes de meserosRoutes'
);

includes(
  kitchenRoute,
  "router.get(\n  '/orders',\n  requireKitchen",
  'Los pedidos de Cocina deben exigir sesión de Cocina'
);

includes(
  kitchenRoute,
  "router.get(\n  '/admin/users',\n  requireAuth",
  'La gestión de usuarios de Cocina debe exigir sesión Admin'
);

includes(
  kitchenRoute,
  "'Pendiente',\n  'Preparando',\n  'Listo'",
  'Los estados de preparación deben estar limitados'
);

includes(
  kitchenRoute,
  "WHERE p.estado = 'Confirmado'",
  'Cocina solamente debe mostrar pedidos Confirmados'
);

includes(
  kitchenRoute,
  'trg_reset_preparacion_al_corregir',
  'Una corrección debe regresar la preparación a Pendiente'
);

includes(
  idempotency,
  'pedidos_idempotencia',
  'La protección debe tener almacenamiento persistente'
);

includes(
  idempotency,
  "state: 'processing'",
  'La protección debe bloquear solicitudes simultáneas'
);

includes(
  kitchenClient,
  '/api/cocina/orders',
  'La interfaz debe consultar únicamente la API de Cocina'
);

assert.ok(
  !kitchenHtml.includes('/api/admin/') &&
  !kitchenClient.includes('/api/admin/'),
  'La aplicación de Cocina no debe consumir rutas administrativas'
);

includes(
  adminKitchen,
  '/api/cocina/admin/users',
  'La gestión Admin debe usar las rutas protegidas de Cocina'
);

const {
  stableStringify,
  requestFingerprint
} = require(
  '../middleware/idempotencia-pedidos'
);
const {
  QUESADILLA_EXTRA_PRICE,
  buildStoredChoice,
  isQuesadillaProduct,
  parseStoredChoice,
  productGuisadoChoices,
  resolveExtraChoice
} = require('../lib/order-items');

assert.strictEqual(
  stableStringify({
    b: 2,
    a: 1,
    requestId: 'uno'
  }),
  stableStringify({
    requestId: 'dos',
    a: 1,
    b: 2
  }),
  'El requestId no debe cambiar la huella del contenido'
);

const fakeRequest = {
  method: 'POST',
  body: {
    total: 100,
    productos: [
      {
        nombre: 'Pambazo',
        cantidad: 2
      }
    ]
  }
};

assert.strictEqual(
  requestFingerprint(
    fakeRequest,
    'public',
    '127.0.0.1'
  ),
  requestFingerprint(
    {
      ...fakeRequest,
      body: {
        productos: [
          {
            cantidad: 2,
            nombre: 'Pambazo'
          }
        ],
        total: 100
      }
    },
    'public',
    '127.0.0.1'
  ),
  'La huella debe ser estable aunque cambie el orden de las propiedades'
);



includes(
  kitchenRoute,
  'buildKitchenChanges',
  'Cocina debe calcular las diferencias exactas de cada corrección'
);

includes(
  kitchenRoute,
  'antes,',
  'Cocina debe consultar la versión anterior del pedido'
);

includes(
  kitchenRoute,
  'despues',
  'Cocina debe consultar la versión nueva del pedido'
);

includes(
  kitchenClient,
  'Cambios pendientes para Cocina',
  'La interfaz debe mostrar los cambios pendientes de forma explícita'
);

includes(
  kitchenClient,
  'PREPARAR EXTRA',
  'La interfaz debe señalar cantidades aumentadas'
);

includes(
  kitchenClient,
  'NO PREPARAR',
  'La interfaz debe señalar productos retirados'
);



// DAILY_FOLIOS_AND_HIDE_READY_V1
const dailyFolios = read('middleware/folios-diarios.js');
includes(server, 'dailyOrderFolioMiddleware',
  'El servidor debe activar los folios diarios');
includes(dailyFolios, 'pedidos_folios_diarios',
  'Debe existir un contador de folios por fecha');
includes(dailyFolios, 'America/Mexico_City',
  'El reinicio diario debe usar Ciudad de México');

assert.strictEqual(
  isQuesadillaProduct({ name: '  Quesadíllas de guisado ', category: 'Antojitos' }),
  true,
  'La detección de quesadillas debe tolerar mayúsculas, tildes y espacios'
);

assert.strictEqual(
  isQuesadillaProduct({ name: 'Taco de cecina', category: 'Tacos' }),
  false,
  'El extra no debe aplicar a productos que no sean quesadillas'
);

const quesadillaProduct = {
  name: 'Quesadilla',
  category: 'Antojitos',
  choices: ['Frita', 'Comal'],
  options: [
    { id: 'tinga', name: 'Tinga', price: 35 },
    { id: 'chicharron', name: 'Chicharrón prensado', price: 35 }
  ]
};
const choices = quesadillaProduct.choices;
const guisados = productGuisadoChoices(quesadillaProduct);

assert.deepStrictEqual(
  guisados,
  ['Tinga', 'Chicharrón prensado'],
  'Los guisados reales de quesadilla deben salir de product.options, no de Frita/Comal'
);

assert.deepStrictEqual(
  choices,
  ['Frita', 'Comal'],
  'Frita/Comal se conservan como preparación principal, no como guisados extra'
);

const extra = resolveExtraChoice({
  product: quesadillaProduct,
  allowedChoices: choices,
  allowedExtraChoices: guisados,
  requestedExtraChoice: 'Chicharrón prensado'
});

assert.strictEqual(extra.unitExtra, QUESADILLA_EXTRA_PRICE,
  'Una quesadilla con guisado extra debe sumar exactamente $5 por unidad');
assert.strictEqual((35 + extra.unitExtra) * 2, 80,
  'Dos quesadillas con extra deben sumar $10 adicionales');
assert.strictEqual((35 + extra.unitExtra) * 5, 200,
  'Cinco quesadillas con extra deben sumar $25 adicionales');

assert.throws(
  () => resolveExtraChoice({
    product: quesadillaProduct,
    allowedChoices: choices,
    allowedExtraChoices: guisados,
    requestedExtraChoice: 'Frita'
  }),
  /guisado extra/,
  'Frita/Comal no deben aceptarse como guisado extra'
);

assert.throws(
  () => resolveExtraChoice({
    product: quesadillaProduct,
    allowedChoices: choices,
    allowedExtraChoices: guisados,
    requestedExtraChoice: 'Precio inventado'
  }),
  /guisado extra/,
  'Un extraChoice inventado debe rechazarse en backend de Personal'
);

assert.deepStrictEqual(
  resolveExtraChoice({
    product: { name: 'Taco', category: 'Tacos' },
    allowedChoices: choices,
    allowedExtraChoices: guisados,
    requestedExtraChoice: 'Chicharrón prensado'
  }),
  { extraChoice: '', unitExtra: 0 },
  'Un producto que no es quesadilla no puede recibir el +$5'
);

assert.deepStrictEqual(
  parseStoredChoice(
    buildStoredChoice('Tinga', 'Chicharrón prensado', 'sin cebolla')
  ),
  {
    choice: 'Tinga',
    extraChoice: 'Chicharrón prensado',
    notes: 'sin cebolla'
  },
  'La representación de Cocina debe conservar guisado principal, extra y nota'
);

const publicRoute = read('routes/pedidos.js');
includes(publicRoute, 'await normalizeProductos',
  'Pedidos públicos deben normalizar y recalcular productos antes de guardar');
includes(publicRoute, 'resolveExtraChoice',
  'Pedidos públicos deben resolver extraChoice desde catálogo, no desde precio final del navegador');

const personalRoute = read('routes/correcciones-personal.js');
includes(personalRoute, 'motivo.length < 5',
  'Correcciones desde Personal deben conservar el motivo obligatorio original');
includes(personalRoute, 'Escribe un motivo de al menos 5 caracteres',
  'Correcciones desde Personal deben conservar el mensaje original de motivo mínimo');
includes(kitchenRoute, ") <> 'Listo'",
  'Cocina no debe listar pedidos Listo');
includes(kitchenClient, "state === 'Listo'",
  'La tarjeta debe retirarse inmediatamente');

console.log(
  '✅ Pruebas de permisos, Cocina e idempotencia superadas.'
);
