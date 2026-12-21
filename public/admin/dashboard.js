// Vista del panel. Los módulos originales conservan el estado y los eventos.
(() => {
  'use strict';
  const app = document.getElementById('adminApp');
  const byId = id => document.getElementById(id);
  const navigation = app.querySelector('.dashboard-nav');
  const views = {
    inicio: ['overview'],
    pedidos: ['brand-orders'],
    historial: ['historyLinks', 'brand-orders', 'soldProductsSection'],
    productos: ['catalogLinks', 'adminPromotionsPanel', 'adminProductsPanel'],
    calculadora: ['calculatorSection'],
    usuarios: ['waiterAccessSection', 'kitchenAccessSection'],
    configuracion: ['brand-settings'],
    respaldos: ['businessProtectionSection']
  };
  const aliases = {
    'brand-orders': 'pedidos',
    soldProductsSection: 'historial',
    dayFilterInput: 'historial',
    adminProductsPanel: 'productos',
    adminPromotionsPanel: 'productos',
    calculatorSection: 'calculadora',
    waiterAccessSection: 'usuarios',
    kitchenAccessSection: 'usuarios',
    'brand-settings': 'configuracion',
    businessProtectionSection: 'respaldos'
  };
  const sections = new Set(Object.values(views).flat());

  function showView(scroll) {
    if (app.classList.contains('hidden')) return;
    const key = location.hash.slice(1);
    const view = Object.hasOwn(views, key) ? key :
      Object.hasOwn(aliases, key) ? aliases[key] : 'inicio';
    app.dataset.view = view;
    for (const id of sections) {
      const section = byId(id);
      if (section) section.hidden = !views[view].includes(id);
    }
    for (const link of navigation.querySelectorAll('a')) {
      if (link.hash === '#' + view) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    byId('orderViewTitle').textContent = view === 'historial' ? 'Historial de pedidos' : 'Pedidos';
    const target = Object.hasOwn(aliases, key) ? key : views[view][0];
    if (view === 'productos' || view === 'usuarios') {
      const toggle = view === 'usuarios' ? 'toggleWaiterAccessBtn' :
        target === 'adminPromotionsPanel' ? 'togglePromosPanelBtn' : 'toggleProductsPanelBtn';
      if (byId(toggle)?.getAttribute('aria-expanded') === 'false') byId(toggle).click();
    }
    if (view === 'respaldos') byId('businessProtectionSection').open = true;
    if (scroll) {
      const anchor = target === key ? byId(target) : navigation;
      anchor?.scrollIntoView({ block: 'start' });
    }
  }

  window.addEventListener('hashchange', () => showView(true));
  // No abrir paneles que cargan datos hasta que la sesión muestre el panel.
  new MutationObserver(() => showView(false)).observe(app, {
    attributes: true, attributeFilter: ['class']
  });
  document.addEventListener('DOMContentLoaded', () => showView(false));
  document.addEventListener('admin:show-orders', () => {
    history.replaceState(null, '', '#pedidos');
    showView(false);
  });
  app.addEventListener('click', event => {
    const link = event.target.closest('a[href^="#"]');
    if (link && link.hash === location.hash) {
      event.preventDefault();
      showView(true);
    }
  });

  const hour = new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City', hour: '2-digit', hourCycle: 'h23'
  });
  const dateLabel = new Intl.DateTimeFormat('es-MX', {
    day: 'numeric', month: 'short', year: 'numeric'
  });
  document.addEventListener('admin:day-rendered', ({ detail: { date, timestamps } }) => {
    const label = dateLabel.format(new Date(date + 'T12:00:00'));
    byId('overviewDate').textContent = label;
    for (const value of app.querySelectorAll('[data-kpi]')) {
      value.textContent = byId(value.dataset.kpi).textContent;
    }
    const pending = byId('kpiPendientes').textContent;
    const status = pending === '1' ? '1 pendiente' : pending + ' pendientes';
    byId('dayStatus').textContent = status + ' · ' + label;

    const counts = Array(8).fill(0);
    for (const timestamp of timestamps) {
      const time = new Date(timestamp);
      if (timestamp && Number.isFinite(time.getTime())) {
        counts[Math.floor(Number(hour.format(time)) / 3)]++;
      }
    }
    const peak = Math.max(...counts);
    const bars = byId('orderBars');
    bars.replaceChildren();
    if (peak) {
      counts.forEach((count, index) => {
        const slot = document.createElement('div');
        const start = String(index * 3).padStart(2, '0') + ' h';
        slot.title = start + ' a ' + (index + 1) * 3 + ' h · ' + count + ' pedidos';
        slot.setAttribute('role', 'img');
        slot.setAttribute('aria-label', slot.title);
        const bar = document.createElement('span');
        bar.style.height = (count / peak * 80) + 'px';
        if (count === peak) bar.className = 'peak';
        bar.dataset.count = count || '';
        slot.append(bar, start);
        bars.append(slot);
      });
    }
    byId('activityCaption').textContent = peak
      ? 'Pedidos por intervalos de tres horas · Ciudad de México'
      : timestamps.length ? 'Sin horarios disponibles.' : 'Sin pedidos en la fecha seleccionada.';
  });
})();
