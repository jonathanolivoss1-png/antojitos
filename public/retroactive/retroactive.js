'use strict';

const get = id => document.getElementById(id);
const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const date = get('date');
const group = get('items');
let latest, catalog, requestId, lastBody;

const utc = value => new Date(value + 'T12:00:00Z');
const iso = value => value.toISOString().slice(0, 10);
function shift(value, days) {
  const day = utc(value);
  day.setUTCDate(day.getUTCDate() + days);
  return iso(day);
}
const monday = value => shift(value, -((utc(value).getUTCDay() + 6) % 7));
function displayDate() {
  const start = monday(date.value);
  const thursday = utc(shift(start, 3));
  const year = thursday.getUTCFullYear();
  const week = 1 + Math.round((utc(start) - utc(monday(year + '-01-04'))) / 604800000);
  get('week').value = year + '-W' + String(week).padStart(2, '0');
  get('selected').textContent = 'Fecha de venta · ' + date.value;
  get('next').disabled = shift(start, 7) > latest;
  get('days').replaceChildren(...Array.from({ length: 7 }, (_, i) => {
    const key = shift(start, i);
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = new Intl.DateTimeFormat('es-MX', {
      timeZone: 'UTC', weekday: 'short', day: 'numeric'
    }).format(utc(key));
    button.disabled = key > latest || key.startsWith('0000');
    button.setAttribute('aria-pressed', String(key === date.value));
    button.onclick = () => { date.value = key; displayDate(); };
    return button;
  }));
}
date.addEventListener('change', () => { if (date.validity.valid) displayDate(); });
get('week').addEventListener('change', event => {
  if (!event.target.value) return;
  const [year, week] = event.target.value.split('-W');
  date.value = [shift(monday(year + '-01-04'), (Number(week) - 1) * 7), latest].sort()[0];
  displayDate();
});
for (const [id, offset] of [['previous', -7], ['next', 7]]) {
  get(id).onclick = () => {
    const key = shift(monday(date.value || latest), offset);
    if (key <= latest && /^\d{4}-/.test(key) && !key.startsWith('0000')) {
      date.value = key;
      displayDate();
    }
  };
}

function options(select, rows) {
  select.replaceChildren(...rows.map(([value, label]) => new Option(label, value)));
}
function addItem() {
  const box = document.createElement('fieldset');
  box.innerHTML = '<label>Producto<select name="productId"></select></label>' +
    '<label>Variante<select name="optionId"></select></label>' +
    '<label>Preparación<select name="choice"></select></label>' +
    '<label>Guisado adicional<select name="extraChoice"></select></label>' +
    '<label>Cantidad<input name="qty" type="number" min="1" max="99" value="1" required></label>' +
    '<label>Precio unitario efectivo<input name="unitPrice" inputmode="decimal" pattern="[0-9]{1,7}(\x5c.[0-9]{1,2})?" required></label>' +
    '<label>Notas<input name="notes" maxlength="160"></label><output></output><button type="button">Quitar</button>';
  const field = name => box.querySelector('[name="' + name + '"]');
  const product = () => catalog.find(item => item.id === field('productId').value);
  options(field('productId'), catalog.map(p => [p.id, p.name]));
  const reference = () => {
    const option = product()?.options.find(p => String(p.id) === field('optionId').value);
    if (option) field('unitPrice').value = (Number(option.price) + (field('extraChoice').value ? 5 : 0)).toFixed(2);
    totals();
  };
  const refresh = () => {
    const p = product();
    options(field('optionId'), (p?.options ?? []).map(x => [x.id, x.name || x.label]));
    options(field('choice'), [['', 'Sin preparación'], ...(p?.choices ?? []).map(x => [x, x])]);
    const extras = /\bquesadillas?\b/i.test(p?.name ?? '') ? p.options.map(x => [x.name, x.name]) : [];
    options(field('extraChoice'), [['', 'Sin extra'], ...extras]);
    reference();
  };
  field('productId').onchange = refresh;
  field('optionId').onchange = reference;
  field('extraChoice').onchange = reference;
  box.oninput = totals;
  box.querySelector('button').onclick = () => { box.remove(); totals(); };
  group.append(box);
  refresh();
}
function totals() {
  let total = 0;
  for (const box of group.children) {
    const getValue = name => Number(box.querySelector('[name="' + name + '"]').value);
    const subtotal = Math.round(getValue('unitPrice') * 100) * getValue('qty');
    box.querySelector('output').textContent = 'Subtotal ' + money.format(subtotal / 100);
    total += subtotal;
  }
  get('total').textContent = money.format(total / 100);
  get('review').disabled = !group.children.length;
}

const status = (message, error) => {
  get('status').textContent = message;
  get('status').classList.toggle('error', Boolean(error));
};
get('add').onclick = () => { if (catalog?.length && group.children.length < 80) addItem(); };
get('cancel').onclick = () => get('confirmation').close();
get('sale').onsubmit = event => {
  event.preventDefault();
  get('summary').textContent = date.value + ' · ' + get('total').textContent;
  get('confirmation').showModal();
};
get('register').onclick = async () => {
  const button = get('register');
  button.disabled = true;
  const values = { date: date.value, tipoEntrega: get('delivery').value,
    items: Array.from(group.children, box => Object.fromEntries(
      Array.from(box.querySelectorAll('[name]'), el => [el.name, el.name === 'qty' ? Number(el.value) : el.value])
    )) };
  const body = JSON.stringify(values);
  if (lastBody !== body) requestId = crypto.randomUUID();
  lastBody = body;
  try {
    const response = await fetch('/api/retroactive-orders', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...values, requestId })
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.message || 'No se pudo registrar la venta.');
    status('Venta registrada · Folio ' + data.folio + ' · ' + data.date);
    lastBody = null;
    group.replaceChildren();
    addItem();
  } catch (error) { status(error.message, true); }
  finally { get('confirmation').close(); button.disabled = false; }
};
(async () => {
  try {
    const response = await fetch('/api/retroactive-orders', { cache: 'no-store' });
    if (!response.ok) throw Error('Inicia sesión como Personal o en Administración.');
    const data = await response.json();
    latest = shift(data.today, -1);
    date.min = '0001-01-01';
    date.max = latest;
    date.value = latest;
    displayDate();
    catalog = [...data.products, ...data.promotions.map(p => ({
      id: 'promo::' + p.id, name: p.title, options: p.prices
    }))].filter(p => Array.isArray(p.options) && p.options.length);
    if (catalog.length) addItem();
    else status('No hay productos o promociones disponibles para registrar.');
  } catch (error) { status(error.message, true); }
})();
