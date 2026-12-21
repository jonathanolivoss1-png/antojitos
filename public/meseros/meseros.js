// PERSONAL_CONTROLLED_CORRECTIONS_V1
// PERSONAL_VISIBLE_NAMES_V1
(() => {
  'use strict';

  const loginScreen = document.getElementById('loginScreen');
  const loginForm = document.getElementById('loginForm');
  const loginError = document.getElementById('loginError');
  const waiterUserInput = document.getElementById('waiterUserInput');
  const waiterPinInput = document.getElementById('waiterPinInput');
  const waiterApp = document.getElementById('waiterApp');
  const waiterNameLabel = document.getElementById('waiterNameLabel');
  const logoutWaiterBtn = document.getElementById('logoutWaiterBtn');
  const installAppBtn = document.getElementById('installAppBtn');

  const catalogSearchInput = document.getElementById('catalogSearchInput');
  const categoryList = document.getElementById('categoryList');
  const catalogStatus = document.getElementById('catalogStatus');
  const catalogGrid = document.getElementById('catalogGrid');

  const openCartBtn = document.getElementById('openCartBtn');
  const cartCountLabel = document.getElementById('cartCountLabel');
  const cartTotalLabel = document.getElementById('cartTotalLabel');
  const cartOverlay = document.getElementById('cartOverlay');
  const closeCartBtn = document.getElementById('closeCartBtn');
  const cartItems = document.getElementById('cartItems');
  const cartSheetTotal = document.getElementById('cartSheetTotal');
  const cartDeliveryLabel = document.getElementById('cartDeliveryLabel');
  const clearCartBtn = document.getElementById('clearCartBtn');
  const sendOrderBtn = document.getElementById('sendOrderBtn');

  const itemOverlay = document.getElementById('itemOverlay');
  const closeItemSheetBtn = document.getElementById('closeItemSheetBtn');
  const itemSheetTitle = document.getElementById('itemSheetTitle');
  const itemSheetDescription = document.getElementById('itemSheetDescription');
  const itemOptionList = document.getElementById('itemOptionList');
  const choiceField = document.getElementById('choiceField');
  const itemChoiceSelect = document.getElementById('itemChoiceSelect');
  const extraChoicePanel = document.getElementById('extraChoicePanel');
  const extraChoiceField = document.getElementById('extraChoiceField');
  const itemExtraChoiceToggle = document.getElementById('itemExtraChoiceToggle');
  const itemExtraChoiceSelect = document.getElementById('itemExtraChoiceSelect');
  const itemQtyMinusBtn = document.getElementById('itemQtyMinusBtn');
  const itemQtyPlusBtn = document.getElementById('itemQtyPlusBtn');
  const itemQtyLabel = document.getElementById('itemQtyLabel');
  const addSelectedItemBtn = document.getElementById('addSelectedItemBtn');
  const addAndContinueItemBtn = document.getElementById('addAndContinueItemBtn');

  const confirmOverlay = document.getElementById('confirmOverlay');
  const confirmSummary = document.getElementById('confirmSummary');
  const cancelConfirmBtn = document.getElementById('cancelConfirmBtn');
  const confirmSendBtn = document.getElementById('confirmSendBtn');

  const successOverlay = document.getElementById('successOverlay');
  const successTitle = document.getElementById('successTitle');
  const successText = document.getElementById('successText');
  const newOrderBtn = document.getElementById('newOrderBtn');
  const toast = document.getElementById('toast');
  const openPersonalCorrectionsBtn = document.getElementById('openPersonalCorrectionsBtn');
  const personalCorrectionLaunch = document.getElementById('personalCorrectionLaunch');
  const personalCorrectionCount = document.getElementById('personalCorrectionCount');
  const personalEditingBanner = document.getElementById('personalEditingBanner');
  const personalEditingTitle = document.getElementById('personalEditingTitle');
  const cancelCorrectionModeBtn = document.getElementById('cancelCorrectionModeBtn');
  const personalCorrectionOverlay = document.getElementById('personalCorrectionOverlay');
  const closePersonalCorrectionsBtn = document.getElementById('closePersonalCorrectionsBtn');
  const refreshPersonalCorrectionsBtn = document.getElementById('refreshPersonalCorrectionsBtn');
  const personalCorrectionOrdersList = document.getElementById('personalCorrectionOrdersList');
  const correctionReasonWrap = document.getElementById('correctionReasonWrap');
  const correctionReasonInput = document.getElementById('correctionReasonInput');
  const confirmTitle = document.getElementById('confirmTitle');

  const QUESADILLA_EXTRA_PRICE = 5;

  let waiter = null;
  let products = [];
  let promotions = [];
  let currentCategory = 'Todos';
  let currentSearch = '';
  let deliveryType = 'Comer aquí';
  let cart = [];
  let selectedEntry = null;
  let selectedOptionId = '';
  let selectedChoice = '';
  let selectedQty = 1;
  let selectedExtraChoiceEnabled = false;
  let selectedExtraChoice = '';
  let settingsStream = null;
  let deferredInstallPrompt = null;
  let sending = false;
  let editingOrder = null;
  let correctionOrders = [];
  let correctionDraftBackup = null;

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeText(value) {
    return String(value || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  function normalizeComparableText(value) {
    return normalizeText(value)
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function isQuesadillaProduct(product = {}) {
    const text = normalizeComparableText(
      [
        product.name,
        product.category
      ].join(' ')
    );
    return /\bquesadillas?\b/.test(text);
  }

  function productGuisadoChoices(product = {}) {
    return Array.isArray(product.options)
      ? product.options
          .map(option => String(option?.name || '').trim())
          .filter(Boolean)
      : [];
  }

  function extraChoiceLabel(extraChoice) {
    return extraChoice
      ? `Guisado extra: ${extraChoice} (+$5)`
      : '';
  }

  function itemChoiceDisplay(item) {
    const parts = [];
    if (item.choice) parts.push(item.choice);
    if (item.extraChoice) parts.push(extraChoiceLabel(item.extraChoice));
    return parts.join(' · ');
  }

  function formatMoney(value) {
    return new Intl.NumberFormat('es-MX', {
      style: 'currency',
      currency: 'MXN',
      maximumFractionDigits: 2
    }).format(Number(value || 0));
  }

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => {
      toast.classList.remove('show');
    }, 2400);
  }

  async function api(path, options = {}) {
    const response = await fetch(path, {
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(waiter && path.startsWith('/api/meseros/') ? { 'X-Staff-Context': waiter.uid } : {}),
        ...(options.headers || {})
      },
      ...options
    });

    const data = await response.json().catch(() => null);

    if (response.status === 401 && waiter) leaveAccount();
    if (!response.ok) {
      const error = new Error(
        data?.message || `Error ${response.status}`
      );
      error.status = response.status;
      throw error;
    }

    return data;
  }

  const accountEvent = 'anafres_staff_session_v2';
  const historyBox = document.getElementById('staffHistory');
  const historyList = document.getElementById('staffOrders');
  const moreOrders = document.getElementById('moreStaffOrders');
  let page = 0;
  let lastStates = null;
  let draftWrites = Promise.resolve();
  let draftKey;
  let activeRequest = 0;
  let leaving = false;

  // The browser never reads the old, unowned cart. Keep the key in memory only.
  const draftName = user => 'anafres_staff_draft_v2:' + user.uid;

  async function readDraft(user) {
    if (!window.crypto?.subtle) {
      showToast('Usa HTTPS para conservar el carrito al recargar.');
      return {};
    }
    draftKey = await crypto.subtle.importKey('raw',
      Uint8Array.from(atob(user.draftKey), c => c.charCodeAt(0)),
      'AES-GCM', false, ['encrypt', 'decrypt']);
    delete user.draftKey;
    const stored = localStorage.getItem(draftName(user));
    if (!stored) return {};
    const { iv, data } = JSON.parse(stored);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(iv) }, draftKey, new Uint8Array(data));
    return JSON.parse(new TextDecoder().decode(plain));
  }

  function saveCart() {
    if (editingOrder || !waiter || !draftKey || leaving) return;
    const name = draftName(waiter);
    const key = draftKey;
    const bytes = new TextEncoder().encode(JSON.stringify({ cart, deliveryType }));
    draftWrites = draftWrites.then(async () => {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes);
      localStorage.setItem(name, JSON.stringify({ iv: [...iv], data: [...new Uint8Array(encrypted)] }));
    }).catch(() => showToast('No se pudo guardar el borrador en este dispositivo.'));
  }

  function leaveAccount() {
    if (leaving) return;
    leaving = true;
    waiter = null;
    draftKey = null;
    stopSettingsStream();
    document.body.replaceChildren();
    location.reload();
  }

  function signalAccountChange() {
    localStorage.setItem(accountEvent, String(Date.now()));
  }

  window.addEventListener('storage', event => {
    if (event.key === accountEvent) leaveAccount();
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) leaveAccount();
  });
  window.addEventListener('pagehide', () => {
    if (waiter) document.body.hidden = true;
  });

  async function refreshOrders(append = false) {
    if (!waiter || leaving) return;
    const request = ++activeRequest;
    const nextPage = append ? page + 1 : 0;
    try {
      const result = await api('/api/meseros/orders/history?page=' + nextPage);
      if (!waiter || request !== activeRequest) return;
      const states = new Map();
      for (const order of result.pedidos) {
        const key = (order.archivado ? 'a:' : 'p:') + order.id;
        const state = order.estado === 'Confirmado' && !order.archivado
          ? order.preparacion : order.estado;
        const label = 'Pedido #' + displayOrderNumber(order);
        const signature = JSON.stringify([state, order.tipoEntrega, order.productos, order.total]);
        states.set(key, signature);
        if (!append && lastStates?.has(key) && lastStates.get(key) !== signature) {
          showToast(label + ' · ' + state);
        }
        const card = document.createElement('article');
        card.className = 'personal-correction-card';
        const title = document.createElement('strong');
        title.textContent = label + ' · ' + state + (order.archivado ? ' · Archivado' : '');
        const line = document.createElement('p');
        line.textContent = new Date(order.fecha).toLocaleString('es-MX') +
          ' · ' + order.tipoEntrega + ' · ' + formatMoney(order.total);
        const items = document.createElement('small');
        items.textContent = order.productos.map(item => item.qty + ' × ' + item.name).join(', ');
        card.append(title, line, items);
        if (!append && states.size === 1) historyList.replaceChildren();
        historyList.append(card);
      }
      if (!append) {
        lastStates = states;
        if (!states.size) historyList.textContent = 'Todavía no tienes pedidos.';
      }
      page = nextPage;
      moreOrders.hidden = !result.hayMas;
    } catch (error) {
      if (error.status === 401) leaveAccount();
      else if (!lastStates) historyList.textContent = 'No se pudo consultar el historial.';
    }
  }

  historyBox.addEventListener('toggle', () => {
    if (historyBox.open) refreshOrders();
  });
  moreOrders.addEventListener('click', () => refreshOrders(true));
  setInterval(() => {
    if (!document.hidden && !(page && historyBox.open)) refreshOrders();
  }, 12000);


  function cartTotals() {
    return cart.reduce(
      (acc, item) => {
        const qty = Number(item.qty || 0);
        acc.units += qty;
        acc.total += Number(item.price || 0) * qty;
        return acc;
      },
      { units: 0, total: 0 }
    );
  }

  function updateCartBar() {
    const totals = cartTotals();
    cartCountLabel.textContent =
      `${totals.units} artículo${totals.units === 1 ? '' : 's'}`;
    cartTotalLabel.textContent =
      formatMoney(totals.total);
    openCartBtn.disabled =
      totals.units <= 0;
    cartSheetTotal.textContent =
      formatMoney(totals.total);
    cartDeliveryLabel.textContent =
      deliveryType;
    updateCorrectionModeUi();
  }

  function setDeliveryType(nextType) {
    deliveryType =
      nextType === 'Para llevar'
        ? 'Para llevar'
        : 'Comer aquí';

    saveCart();

    document
      .querySelectorAll('[data-delivery-type]')
      .forEach(button => {
        button.classList.toggle(
          'active',
          button.dataset.deliveryType === deliveryType
        );
      });

    updateCartBar();
  }

  async function setAuthenticated(authenticated, user = null) {
    if (!authenticated && waiter) return leaveAccount();
    if (authenticated) {
      if (!user?.uid || !user.draftKey) return leaveAccount();
      let data = {};
      try {
        data = await readDraft(user);
      } catch {
        draftKey = null;
        showToast('No se pudo leer el borrador. Se conservará sin cambios.');
      }
      if (leaving) return;
      cart = Array.isArray(data.cart) ? data.cart.filter(item => item && Number(item.qty) > 0).slice(0, 100) : [];
      setDeliveryType(data.deliveryType);
      renderCart();
      waiter = user;
      refreshOrders();
    }
    loginScreen.classList.toggle('hidden', authenticated);
    waiterApp.classList.toggle('hidden', !authenticated);

    if (authenticated) {
      waiterNameLabel.textContent =
        `${user?.nombre || user?.usuario || 'Personal'} · Los Anafres`;
      loadCatalog();
      startSettingsStream();
    } else {
      stopSettingsStream();
    }
  }

  async function checkSession() {
    try {
      const result = await api('/api/meseros/session');

      await setAuthenticated(
        Boolean(result.authenticated),
        result.mesero || null
      );
    } catch {
      setAuthenticated(false);
    }
  }

  async function handleLogin(event) {
    event.preventDefault();
    loginError.textContent = '';

    const usuario = waiterUserInput.value.trim();
    const pin = waiterPinInput.value.trim();

    try {
      const result = await api('/api/meseros/login', {
        method: 'POST',
        body: JSON.stringify({ usuario, pin })
      });

      waiterPinInput.value = '';
      signalAccountChange();
      await setAuthenticated(true, result.mesero);
      showToast('Acceso correcto');
    } catch (error) {
      loginError.textContent =
        error.message || 'No se pudo iniciar sesión';
    }
  }

  async function logout() {
    logoutWaiterBtn.disabled = true;
    try {
      await draftWrites;
      await api('/api/meseros/logout', { method: 'POST', body: '{}' });
      signalAccountChange();
      leaveAccount();
    } catch {
      logoutWaiterBtn.disabled = false;
      showToast('No se pudo cerrar la sesión. Vuelve a intentarlo.');
    }
  }

  function normalizeProduct(product = {}) {
    return {
      id: String(product.id || ''),
      name: String(product.name || ''),
      description: String(product.description || ''),
      image: String(product.image || ''),
      category: String(product.category || 'General'),
      tag: String(product.tag || ''),
      note: String(product.note || ''),
      active: product.active !== false,
      available: product.available !== false,
      choices: Array.isArray(product.choices)
        ? product.choices.map(String)
        : [],
      options: Array.isArray(product.options)
        ? product.options
            .map(option => ({
              id: String(option?.id || ''),
              name: String(option?.name || ''),
              price: Number(option?.price || 0)
            }))
            .filter(option => option.id && option.name)
        : []
    };
  }

  function normalizePromotion(promo = {}) {
    return {
      id: String(promo.id || ''),
      title: String(promo.title || ''),
      text: String(promo.text || ''),
      chip: String(promo.chip || 'Promo'),
      active: promo.active !== false,
      prices: Array.isArray(promo.prices)
        ? promo.prices
            .map(price => ({
              id: String(price?.id || ''),
              label: String(price?.label || price?.name || ''),
              price: Number(price?.price || 0)
            }))
            .filter(price => price.id && price.label)
        : []
    };
  }

  async function loadCatalog() {
    catalogStatus.textContent = 'Actualizando catálogo...';

    try {
      const result = await api('/api/admin/public-settings');
      const settings = result.settings || {};

      products = Array.isArray(settings.products)
        ? settings.products
            .map(normalizeProduct)
            .filter(product =>
              product.id &&
              product.name &&
              product.active &&
              product.available &&
              product.options.length
            )
        : [];

      promotions = Array.isArray(settings.promotions)
        ? settings.promotions
            .map(normalizePromotion)
            .filter(promo =>
              promo.id &&
              promo.title &&
              promo.active &&
              promo.prices.length
            )
        : [];

      renderCategories();
      renderCatalog();
      catalogStatus.textContent =
        'Catálogo sincronizado con Admin';
    } catch (error) {
      catalogStatus.textContent =
        'No se pudo actualizar el catálogo';
      showToast(error.message || 'Error de catálogo');
    }
  }

  function startSettingsStream() {
    stopSettingsStream();

    if (typeof EventSource !== 'function') return;

    settingsStream = new EventSource(
      '/api/admin/public-settings/stream'
    );

    ['products-updated', 'promotions-updated'].forEach(eventName => {
      settingsStream.addEventListener(eventName, () => {
        loadCatalog();
        showToast('Catálogo actualizado');
      });
    });

    settingsStream.onerror = () => {
      setTimeout(() => {
        if (waiter && !settingsStream) {
          startSettingsStream();
        }
      }, 5000);
    };
  }

  function stopSettingsStream() {
    settingsStream?.close();
    settingsStream = null;
  }

  function categories() {
    const values = new Set(['Todos', 'Promociones']);

    products.forEach(product => {
      if (product.category) {
        values.add(product.category);
      }
    });

    return Array.from(values);
  }

  function renderCategories() {
    const available = categories();

    if (!available.includes(currentCategory)) {
      currentCategory = 'Todos';
    }

    categoryList.innerHTML = available
      .map(category => `
        <button
          class="category-chip ${category === currentCategory ? 'active' : ''}"
          type="button"
          data-category="${escapeHtml(category)}"
        >
          ${escapeHtml(category)}
        </button>
      `)
      .join('');
  }

  function productMinPrice(product) {
    return Math.min(
      ...product.options.map(option => Number(option.price || 0))
    );
  }

  function promoMinPrice(promo) {
    return Math.min(
      ...promo.prices.map(price => Number(price.price || 0))
    );
  }

  function matchesSearch(entry) {
    if (!currentSearch) return true;
    return normalizeText(
      [
        entry.name,
        entry.description,
        entry.category,
        entry.tag
      ].join(' ')
    ).includes(currentSearch);
  }

  function renderCatalog() {
    const productEntries = products
      .map(product => ({
        kind: 'product',
        id: product.id,
        name: product.name,
        description: product.description,
        category: product.category,
        tag: product.tag || product.category,
        image: product.image,
        price: productMinPrice(product)
      }))
      .filter(entry =>
        (currentCategory === 'Todos' ||
          currentCategory === entry.category) &&
        matchesSearch(entry)
      );

    const promoEntries = promotions
      .map(promo => ({
        kind: 'promotion',
        id: promo.id,
        name: promo.title,
        description: promo.text,
        category: 'Promociones',
        tag: promo.chip || 'Promo',
        image: '',
        price: promoMinPrice(promo)
      }))
      .filter(entry =>
        (currentCategory === 'Todos' ||
          currentCategory === 'Promociones') &&
        matchesSearch(entry)
      );

    const entries = [...promoEntries, ...productEntries];

    if (!entries.length) {
      catalogGrid.innerHTML = `
        <div class="empty">
          No hay productos que coincidan con la búsqueda.
        </div>
      `;
      return;
    }

    catalogGrid.innerHTML = entries
      .map(entry => `
        <article class="catalog-card">
          ${
            entry.image
              ? `<img class="catalog-image" src="${escapeHtml(entry.image)}" alt="" loading="lazy" />`
              : `<div class="catalog-placeholder">${entry.kind === 'promotion' ? '🎉' : '🌮'}</div>`
          }
          <div class="catalog-body">
            <span class="catalog-tag">${escapeHtml(entry.tag)}</span>
            <h3>${escapeHtml(entry.name)}</h3>
            <span class="catalog-price">Desde ${formatMoney(entry.price)}</span>
            <button
              type="button"
              data-open-kind="${entry.kind}"
              data-open-id="${escapeHtml(entry.id)}"
            >
              Agregar
            </button>
          </div>
        </article>
      `)
      .join('');
  }

  function openOverlay(element) {
    element.classList.remove('hidden');
    element.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
  }

  function closeOverlay(element) {
    element.classList.add('hidden');
    element.setAttribute('aria-hidden', 'true');

    if (
      itemOverlay.classList.contains('hidden') &&
      cartOverlay.classList.contains('hidden') &&
      confirmOverlay.classList.contains('hidden') &&
      successOverlay.classList.contains('hidden')
    ) {
      document.body.style.overflow = '';
    }
  }

  function selectedOptions() {
    if (!selectedEntry) return [];

    return selectedEntry.kind === 'promotion'
      ? selectedEntry.data.prices.map(price => ({
          id: price.id,
          name: price.label,
          price: price.price
        }))
      : selectedEntry.data.options;
  }

  function renderItemSheet() {
    if (!selectedEntry) return;

    const data = selectedEntry.data;
    const options = selectedOptions();
    const current =
      options.find(option => option.id === selectedOptionId) ||
      options[0];

    selectedOptionId = current?.id || '';

    itemSheetTitle.textContent =
      selectedEntry.kind === 'promotion'
        ? `Promoción: ${data.title}`
        : data.name;

    itemSheetDescription.textContent =
      selectedEntry.kind === 'promotion'
        ? data.text
        : data.description || data.note || '';

    itemOptionList.innerHTML = options
      .map(option => `
        <button
          class="option-button ${option.id === selectedOptionId ? 'active' : ''}"
          type="button"
          data-select-option="${escapeHtml(option.id)}"
        >
          <span>${escapeHtml(option.name)}</span>
          <strong>${formatMoney(option.price)}</strong>
        </button>
      `)
      .join('');

    const choices =
      selectedEntry.kind === 'product'
        ? data.choices
        : [];

    choiceField.classList.toggle(
      'hidden',
      choices.length === 0
    );

    itemChoiceSelect.innerHTML = choices
      .map(choice => `
        <option value="${escapeHtml(choice)}">${escapeHtml(choice)}</option>
      `)
      .join('');

    if (choices.length) {
      selectedChoice =
        selectedChoice && choices.includes(selectedChoice)
          ? selectedChoice
          : choices[0];
      itemChoiceSelect.value = selectedChoice;
    } else {
      selectedChoice = '';
    }

    const isQuesadilla =
      selectedEntry.kind === 'product' &&
      isQuesadillaProduct(data) &&
      productGuisadoChoices(data).length > 0;
    const guisadoChoices = productGuisadoChoices(data);

    extraChoicePanel?.classList.toggle('hidden', !isQuesadilla);
    if (!isQuesadilla) {
      selectedExtraChoiceEnabled = false;
      selectedExtraChoice = '';
    }

    if (itemExtraChoiceToggle) {
      itemExtraChoiceToggle.checked =
        Boolean(selectedExtraChoiceEnabled && isQuesadilla);
    }

    extraChoiceField?.classList.toggle(
      'hidden',
      !isQuesadilla || !selectedExtraChoiceEnabled
    );

    if (itemExtraChoiceSelect) {
      itemExtraChoiceSelect.innerHTML = guisadoChoices
        .map(choice => `
          <option value="${escapeHtml(choice)}">${escapeHtml(choice)}</option>
        `)
        .join('');
      if (
        selectedExtraChoice &&
        guisadoChoices.includes(selectedExtraChoice)
      ) {
        itemExtraChoiceSelect.value = selectedExtraChoice;
      } else if (guisadoChoices.length) {
        selectedExtraChoice = guisadoChoices[0];
        itemExtraChoiceSelect.value = selectedExtraChoice;
      }
    }

    itemQtyLabel.textContent = String(selectedQty);
    const unitExtra =
      isQuesadilla && selectedExtraChoiceEnabled
        ? QUESADILLA_EXTRA_PRICE
        : 0;
    const totalPrice =
      (Number(current?.price || 0) + unitExtra) * selectedQty;
    addSelectedItemBtn.textContent =
      `Agregar a la orden · ${formatMoney(totalPrice)}`;
    addAndContinueItemBtn?.classList.toggle(
      'hidden',
      selectedEntry.kind !== 'product'
    );
  }

  function openItem(kind, id) {
    const data =
      kind === 'promotion'
        ? promotions.find(promo => promo.id === id)
        : products.find(product => product.id === id);

    if (!data) {
      showToast('El artículo ya no está disponible');
      return;
    }

    selectedEntry = { kind, data };
    selectedChoice = '';
    selectedQty = 1;
    selectedExtraChoiceEnabled = false;
    selectedExtraChoice = '';

    const options =
      kind === 'promotion'
        ? data.prices
        : data.options;

    selectedOptionId =
      String(options[0]?.id || '');

    renderItemSheet();
    openOverlay(itemOverlay);
  }

  function buildSelectedCartItem() {
    if (!selectedEntry || !selectedOptionId) return;

    const options = selectedOptions();
    const option = options.find(
      item => item.id === selectedOptionId
    );

    if (!option) return;

    const choice =
      selectedEntry.kind === 'product'
        ? String(selectedChoice || itemChoiceSelect.value || '')
        : '';

    const canUseExtra =
      selectedEntry.kind === 'product' &&
      isQuesadillaProduct(selectedEntry.data) &&
      productGuisadoChoices(selectedEntry.data).includes(selectedExtraChoice);

    const extraChoice =
      canUseExtra && selectedExtraChoiceEnabled
        ? selectedExtraChoice
        : '';

    const productId =
      selectedEntry.kind === 'promotion'
        ? `promo::${selectedEntry.data.id}`
        : selectedEntry.data.id;

    const name =
      selectedEntry.kind === 'promotion'
        ? `Promoción: ${selectedEntry.data.title} - ${option.name}`
        : `${selectedEntry.data.name} - ${option.name}`;

    const key = [
      selectedEntry.kind,
      productId,
      option.id,
      choice || 'base',
      extraChoice || 'sin-extra'
    ].join('::');

    return {
      key,
      kind: selectedEntry.kind,
      productId,
      optionId: option.id,
      choice,
      extraChoice,
      name,
      price:
        Number(option.price || 0) +
        (extraChoice ? QUESADILLA_EXTRA_PRICE : 0),
      qty: selectedQty,
      notes: ''
    };
  }

  function mergeCartItem(item) {
    if (!item) return;

    const existing = cart.find(entry => entry.key === item.key);

    if (existing) {
      existing.qty = Math.min(
        99,
        Number(existing.qty || 0) + Number(item.qty || 1)
      );
    } else {
      cart.push(item);
    }
  }

  function addSelectedItem() {
    const item = buildSelectedCartItem();
    if (!item) return;

    mergeCartItem(item);

    saveCart();
    renderCart();
    updateCartBar();
    closeOverlay(itemOverlay);
    showToast('Agregado a la orden');
  }

  function renderCart() {
    if (!cart.length) {
      cartItems.innerHTML = `
        <div class="empty">
          Todavía no has agregado productos.
        </div>
      `;
      updateCartBar();
      return;
    }

    cartItems.innerHTML = cart
      .map((item, index) => `
        <article class="cart-item" data-cart-index="${index}">
          <div class="cart-item-top">
            <div>
              <strong>${escapeHtml(item.name)}</strong>
              ${
                itemChoiceDisplay(item)
                  ? `<p class="muted">${escapeHtml(itemChoiceDisplay(item))}</p>`
                  : ''
              }
            </div>
            <span class="cart-item-price">
              ${formatMoney(Number(item.price || 0) * Number(item.qty || 0))}
            </span>
          </div>

          <div class="cart-item-actions">
            <button type="button" data-cart-action="minus">−</button>
            <button type="button" aria-label="Cantidad">${Number(item.qty || 1)}</button>
            <button type="button" data-cart-action="plus">+</button>
            <button class="remove-btn" type="button" data-cart-action="remove">Eliminar</button>
          </div>

          <textarea
            class="cart-note"
            data-cart-note
            maxlength="160"
            placeholder="Observaciones: sin cebolla, salsa aparte..."
          >${escapeHtml(item.notes || '')}</textarea>
        </article>
      `)
      .join('');

    updateCartBar();
  }

  function updateCartItem(index, delta) {
    const item = cart[index];
    if (!item) return;

    item.qty = Math.max(
      0,
      Math.min(99, Number(item.qty || 0) + delta)
    );

    if (item.qty <= 0) {
      cart.splice(index, 1);
    }

    saveCart();
    renderCart();
  }

  function clearCart() {
    if (editingOrder) {
      cancelCorrectionMode();
      return;
    }
    if (cart.length && !window.confirm('¿Vaciar toda la orden?')) return;
    cart = [];
    saveCart();
    renderCart();
    updateCartBar();
    closeOverlay(cartOverlay);
  }

  function openCart() {
    if (!cart.length) return;
    renderCart();
    openOverlay(cartOverlay);
  }

  function displayOrderNumber(order, fallback = '') {
    const value = Number(
      order?.folio || order?.numeroPedido || fallback || order?.id || 0
    );
    return Number.isFinite(value) && value > 0 ? value : '';
  }

  function showConfirmation() {
    if (!cart.length) {
      showToast('Agrega productos antes de enviar');
      return;
    }
    if (editingOrder && correctionReasonInput.value.trim().length < 5) {
      showToast('Escribe el motivo del cambio');
      correctionReasonInput.focus();
      return;
    }
    const totals = cartTotals();
    confirmTitle.textContent = editingOrder ? `Confirmar cambios del pedido #${displayOrderNumber(editingOrder)}` : 'Confirmar orden';
    confirmSummary.textContent = `${editingOrder ? `Corrección · ${deliveryType}` : deliveryType} · ${totals.units} artículo${totals.units === 1 ? '' : 's'} · ${formatMoney(totals.total)}`;
    closeOverlay(cartOverlay);
    openOverlay(confirmOverlay);
  }

  async function sendOrder() {
    if (sending || !cart.length) return;
    sending = true;
    confirmSendBtn.disabled = true;
    confirmSendBtn.textContent = editingOrder ? 'Guardando cambios...' : 'Enviando...';
    try {
      const correction = Boolean(editingOrder);
      const endpoint = correction ? `/api/meseros/orders/${editingOrder.id}/correction` : '/api/meseros/orders';
      // PERSONAL_ORDER_REQUEST_ID_V1
      const requestId =
        correction
          ? null
          : (
              window.crypto &&
              typeof window.crypto.randomUUID === 'function'
                ? window.crypto.randomUUID()
                : [
                    'personal',
                    Date.now(),
                    Math.random().toString(36).slice(2)
                  ].join('-')
            );

      const body = {
        requestId,
        tipoEntrega: deliveryType,
        items: cart.map(item => ({
          kind: item.kind,
          productId: item.productId,
          optionId: item.optionId,
          choice: item.choice || '',
          extraChoice: item.extraChoice || '',
          notes: item.notes || '',
          qty: item.qty
        }))
      };
      if (correction) {
        body.motivo = correctionReasonInput.value.trim();
        body.revision = editingOrder.revision;
      }
      const result = await api(endpoint, { method: correction ? 'PUT' : 'POST', body: JSON.stringify(body) });
      const order = result.pedido || {};
      closeOverlay(confirmOverlay);
      if (correction) {
        const correctedId = editingOrder.id;
        const correctedNumber = displayOrderNumber(
          editingOrder, correctedId
        );

        restoreNormalDraft(false);
        await loadCorrectableOrders(false);
        successTitle.textContent = `Pedido #${correctedNumber} corregido`;
        successText.textContent = `${order.tipoEntrega || deliveryType} · ${formatMoney(order.total || 0)} · Cambios guardados en el historial`;
      } else {
        cart = [];
        saveCart();
        renderCart();
        updateCartBar();
        successTitle.textContent = `Orden #${displayOrderNumber(order)} enviada`;
        successText.textContent = `${order.tipoEntrega || deliveryType} · ${formatMoney(order.total || 0)} · Estado Confirmado`;
      }
      refreshOrders();
      openOverlay(successOverlay);
    } catch (error) {
      if (error.status === 401) {
        closeOverlay(confirmOverlay);
        setAuthenticated(false);
        showToast('Tu sesión terminó. Vuelve a entrar.');
        return;
      }
      if (editingOrder && error.status === 409) {
        closeOverlay(confirmOverlay);
        showToast(error.message || 'El pedido cambió. Vuelve a cargarlo.');
        await loadCorrectableOrders(false);
        return;
      }
      showToast(error.message || (editingOrder ? 'No se pudo corregir el pedido' : 'No se pudo enviar la orden'));
    } finally {
      sending = false;
      confirmSendBtn.disabled = false;
      confirmSendBtn.textContent = editingOrder ? 'Confirmar cambios' : 'Confirmar y enviar';
    }
  }

  function newOrder() {
    closeOverlay(successOverlay);
    catalogSearchInput.value = '';
    currentSearch = '';
    currentCategory = 'Todos';
    renderCategories();
    renderCatalog();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function cloneValue(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function parseStoredChoice(value) {
    const text = String(value || '').trim();
    const parsed = { choice: '', extraChoice: '', notes: '' };
    if (!text) return parsed;

    text.split(' · ').forEach(part => {
      const clean = part.trim();
      if (!clean) return;
      if (clean.startsWith('Nota: ')) {
        parsed.notes = clean.slice(6).trim();
        return;
      }
      if (clean.startsWith('Guisado extra: ')) {
        parsed.extraChoice = clean
          .slice('Guisado extra: '.length)
          .replace(/\s*\(\+\$5\)\s*$/, '')
          .trim();
        return;
      }
      if (!parsed.choice) parsed.choice = clean;
    });

    return parsed;
  }

  function currentCatalogPrice(productId, optionId, extraChoice = '') {
    if (String(productId).startsWith('promo::')) {
      const promo = promotions.find(item => String(item.id) === String(productId).slice(7));
      const option = promo?.prices.find(item => String(item.id) === String(optionId));
      return option ? Number(option.price || 0) : null;
    }
    const product = products.find(item => String(item.id) === String(productId));
    const option = product?.options.find(item => String(item.id) === String(optionId));
    if (!option) return null;
    const extra =
      extraChoice &&
      isQuesadillaProduct(product) &&
      productGuisadoChoices(product).includes(extraChoice)
        ? QUESADILLA_EXTRA_PRICE
        : 0;
    return Number(option.price || 0) + extra;
  }

  function orderProductToCartItem(product, index) {
    const productId = String(product.productId || '');
    const optionId = String(product.optionId || '');
    const parsed = parseStoredChoice(product.choice);
    const currentPrice = currentCatalogPrice(productId, optionId, parsed.extraChoice);
    const kind = productId.startsWith('promo::') ? 'promotion' : 'product';
    return {
      key: [kind, productId, optionId, parsed.choice || 'base', parsed.extraChoice || 'sin-extra', index].join('::'),
      kind,
      productId,
      optionId,
      choice: parsed.choice,
      extraChoice: parsed.extraChoice,
      notes: parsed.notes,
      name: String(product.name || 'Producto'),
      price: currentPrice == null ? Number(product.price || 0) : currentPrice,
      qty: Math.max(1, Number(product.qty || 1))
    };
  }

  function updateCorrectionModeUi() {
    const editing = Boolean(editingOrder);
    personalCorrectionLaunch?.classList.toggle('hidden', editing);
    personalEditingBanner?.classList.toggle('hidden', !editing);
    correctionReasonWrap?.classList.toggle('hidden', !editing);
    if (personalEditingTitle) personalEditingTitle.textContent = editing ? `Corrigiendo pedido #${displayOrderNumber(editingOrder)}` : 'Corrigiendo pedido';
    if (sendOrderBtn) sendOrderBtn.textContent = editing ? 'Guardar cambios' : 'Enviar orden';
    if (clearCartBtn) clearCartBtn.textContent = editing ? 'Cancelar corrección' : 'Vaciar';
    if (cartDeliveryLabel) cartDeliveryLabel.textContent = editing ? `Pedido #${displayOrderNumber(editingOrder)} · ${deliveryType}` : deliveryType;
  }

  function renderCorrectableOrders() {
    if (!personalCorrectionOrdersList) return;
    if (!correctionOrders.length) {
      personalCorrectionOrdersList.innerHTML = '<div class="personal-correction-empty">No hay pedidos internos Confirmados para corregir.</div>';
      if (personalCorrectionCount) personalCorrectionCount.textContent = 'No hay pedidos Confirmados disponibles.';
      return;
    }
    if (personalCorrectionCount) personalCorrectionCount.textContent = `${correctionOrders.length} pedido${correctionOrders.length === 1 ? '' : 's'} disponible${correctionOrders.length === 1 ? '' : 's'} para corregir.`;
    personalCorrectionOrdersList.innerHTML = correctionOrders.map(order => {
      const items = Array.isArray(order.productos) ? order.productos : [];
      const summary = items.slice(0, 4).map(item => `${Number(item.qty || 1)}x ${escapeHtml(item.name || 'Producto')}`).join(' · ');
      return `<article class="personal-correction-card"><div class="personal-correction-card-top"><div><strong>Pedido #${displayOrderNumber(order)}</strong><p>${escapeHtml(order.tipoEntrega || '-')} · ${formatMoney(order.total || 0)}</p></div><small>${escapeHtml(order.estado || 'Confirmado')}</small></div><small>${summary || 'Sin productos'}${items.length > 4 ? '…' : ''}</small><button type="button" data-correct-order-id="${Number(order.id)}">Modificar este pedido</button></article>`;
    }).join('');
  }

  async function loadCorrectableOrders(openAfter = false) {
    if (!personalCorrectionOrdersList) return;
    personalCorrectionOrdersList.innerHTML = '<div class="personal-correction-empty">Actualizando pedidos…</div>';
    try {
      const result = await api('/api/meseros/orders/correctable');
      correctionOrders = Array.isArray(result.pedidos) ? result.pedidos : [];
      renderCorrectableOrders();
      if (openAfter) openOverlay(personalCorrectionOverlay);
    } catch (error) {
      if (error.status === 401) {
        setAuthenticated(false);
        showToast('Tu sesión terminó. Vuelve a entrar.');
        return;
      }
      personalCorrectionOrdersList.innerHTML = `<div class="personal-correction-empty">${escapeHtml(error.message || 'No se pudieron cargar los pedidos')}</div>`;
    }
  }

  function startCorrection(order) {
    const items = Array.isArray(order?.productos) ? order.productos : [];
    if (!items.length || items.some(item => !item?.productId || !item?.optionId)) {
      showToast('Este pedido antiguo no tiene datos suficientes para corregirse.');
      return;
    }
    correctionDraftBackup = { cart: cloneValue(cart), deliveryType };
    editingOrder = cloneValue(order);
    cart = items.map(orderProductToCartItem);
    correctionReasonInput.value = '';
    setDeliveryType(order.tipoEntrega);
    renderCart();
    updateCartBar();
    closeOverlay(personalCorrectionOverlay);
    openOverlay(cartOverlay);
  }

  function restoreNormalDraft(showMessage = false) {
    const backup = correctionDraftBackup || { cart: [], deliveryType: 'Comer aquí' };
    editingOrder = null;
    correctionDraftBackup = null;
    cart = Array.isArray(backup.cart) ? cloneValue(backup.cart) : [];
    correctionReasonInput.value = '';
    setDeliveryType(backup.deliveryType);
    saveCart();
    renderCart();
    updateCartBar();
    if (showMessage) showToast('Corrección cancelada');
  }

  function cancelCorrectionMode() {
    if (!editingOrder) return;
    if (!window.confirm('¿Cancelar la corrección y regresar a tu orden anterior?')) return;
    closeOverlay(cartOverlay);
    restoreNormalDraft(true);
  }

  function addAndContinueSelection() {
    const item = buildSelectedCartItem();
    if (!item) return;
    mergeCartItem(item);
    saveCart();
    renderCart();
    updateCartBar();
    selectedQty = 1;
    selectedExtraChoiceEnabled = false;
    selectedExtraChoice = '';
    if (selectedEntry?.kind === 'product') {
      const options = selectedOptions();
      const currentIndex = options.findIndex(
        option => option.id === selectedOptionId
      );
      const nextOption =
        options.length > 1
          ? options[(currentIndex + 1 + options.length) % options.length]
          : options[0];
      selectedOptionId = String(nextOption?.id || selectedOptionId || '');
    }
    renderItemSheet();
    showToast('Agregado. Puedes elegir otra variante.');
  }

  function setupInstall() {
    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      deferredInstallPrompt = event;
      installAppBtn.classList.remove('hidden');
    });

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      installAppBtn.classList.add('hidden');
      showToast('Aplicación instalada');
    });

    const isIos =
      /iphone|ipad|ipod/i.test(navigator.userAgent);

    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true;

    if (isIos && !standalone) {
      installAppBtn.classList.remove('hidden');
    }

    installAppBtn.addEventListener('click', async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice.catch(() => {});
        deferredInstallPrompt = null;
        installAppBtn.classList.add('hidden');
        return;
      }

      showToast(
        'En iPhone: Compartir → Agregar a pantalla de inicio'
      );
    });

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker
          .register('./sw.js', { scope: './' })
          .catch(error => {
            console.warn('No se pudo registrar la app del personal', error);
          });
      });
    }
  }

  loginForm.addEventListener('submit', handleLogin);
  logoutWaiterBtn.addEventListener('click', logout);
  openPersonalCorrectionsBtn?.addEventListener('click', () => void loadCorrectableOrders(true));
  closePersonalCorrectionsBtn?.addEventListener('click', () => closeOverlay(personalCorrectionOverlay));
  refreshPersonalCorrectionsBtn?.addEventListener('click', () => void loadCorrectableOrders(false));
  personalCorrectionOrdersList?.addEventListener('click', event => {
    const button = event.target.closest('[data-correct-order-id]');
    if (!button) return;
    const id = Number(button.dataset.correctOrderId);
    const order = correctionOrders.find(item => Number(item.id) === id);
    if (order) startCorrection(order);
  });
  cancelCorrectionModeBtn?.addEventListener('click', cancelCorrectionMode);


  document
    .querySelectorAll('[data-delivery-type]')
    .forEach(button => {
      button.addEventListener('click', () => {
        setDeliveryType(button.dataset.deliveryType);
      });
    });

  catalogSearchInput.addEventListener('input', () => {
    currentSearch = normalizeText(
      catalogSearchInput.value
    );
    renderCatalog();
  });

  categoryList.addEventListener('click', event => {
    const button = event.target.closest('[data-category]');
    if (!button) return;

    currentCategory = button.dataset.category;
    renderCategories();
    renderCatalog();
  });

  catalogGrid.addEventListener('click', event => {
    const button = event.target.closest('[data-open-kind]');
    if (!button) return;

    openItem(
      button.dataset.openKind,
      button.dataset.openId
    );
  });

  itemOptionList.addEventListener('click', event => {
    const button = event.target.closest('[data-select-option]');
    if (!button) return;

    selectedOptionId = button.dataset.selectOption;
    renderItemSheet();
  });

  itemQtyMinusBtn.addEventListener('click', () => {
    selectedQty = Math.max(1, selectedQty - 1);
    renderItemSheet();
  });

  itemQtyPlusBtn.addEventListener('click', () => {
    selectedQty = Math.min(99, selectedQty + 1);
    renderItemSheet();
  });

  closeItemSheetBtn.addEventListener('click', () => {
    closeOverlay(itemOverlay);
  });

  itemExtraChoiceToggle?.addEventListener('change', () => {
    selectedExtraChoiceEnabled = Boolean(itemExtraChoiceToggle.checked);
    if (!selectedExtraChoiceEnabled) selectedExtraChoice = '';
    renderItemSheet();
  });
  itemExtraChoiceSelect?.addEventListener('change', () => {
    selectedExtraChoice = itemExtraChoiceSelect.value || '';
    renderItemSheet();
  });
  itemChoiceSelect.addEventListener('change', () => {
    selectedChoice = itemChoiceSelect.value || '';
  });
  addAndContinueItemBtn?.addEventListener('click', addAndContinueSelection);
  addSelectedItemBtn.addEventListener('click', addSelectedItem);
  openCartBtn.addEventListener('click', openCart);
  closeCartBtn.addEventListener('click', () => closeOverlay(cartOverlay));
  clearCartBtn.addEventListener('click', clearCart);
  sendOrderBtn.addEventListener('click', showConfirmation);
  cancelConfirmBtn.addEventListener('click', () => {
    closeOverlay(confirmOverlay);
    openOverlay(cartOverlay);
  });
  confirmSendBtn.addEventListener('click', sendOrder);
  newOrderBtn.addEventListener('click', newOrder);

  cartItems.addEventListener('click', event => {
    const action = event.target.closest('[data-cart-action]');
    if (!action) return;

    const row = action.closest('[data-cart-index]');
    const index = Number(row?.dataset.cartIndex);

    if (!Number.isInteger(index)) return;

    if (action.dataset.cartAction === 'plus') {
      updateCartItem(index, 1);
    }

    if (action.dataset.cartAction === 'minus') {
      updateCartItem(index, -1);
    }

    if (action.dataset.cartAction === 'remove') {
      cart.splice(index, 1);
      saveCart();
      renderCart();
    }
  });

  cartItems.addEventListener('input', event => {
    const input = event.target.closest('[data-cart-note]');
    if (!input) return;

    const row = input.closest('[data-cart-index]');
    const index = Number(row?.dataset.cartIndex);

    if (!cart[index]) return;

    cart[index].notes = input.value.slice(0, 160);
    saveCart();
  });

  [itemOverlay, cartOverlay, confirmOverlay, personalCorrectionOverlay].forEach(overlay => {
    overlay.addEventListener('click', event => {
      if (event.target === overlay) {
        closeOverlay(overlay);
      }
    });
  });

  window.addEventListener('focus', () => {
    if (waiter) { loadCatalog(); refreshOrders(); }
  });

  setDeliveryType(deliveryType);
  renderCart();
  updateCartBar();
  setupInstall();
  checkSession();
})();
