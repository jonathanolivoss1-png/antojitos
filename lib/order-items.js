'use strict';

const QUESADILLA_EXTRA_PRICE = 5;

function normalizeComparableText(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function isQuesadillaProduct(product = {}) {
  const text = normalizeComparableText(
    [
      product.name,
      product.nombre,
      product.category,
      product.categoria
    ].join(' ')
  );

  return /\bquesadillas?\b/.test(text);
}

function productGuisadoChoices(product = {}) {
  if (!Array.isArray(product.options)) return [];

  return product.options
    .map(option => String(option?.name || '').trim())
    .filter(Boolean);
}

function extraChoiceLabel(extraChoice) {
  const value = String(extraChoice || '').trim();
  return value ? `Guisado extra: ${value} (+$5)` : '';
}

function buildStoredChoice(choice, extraChoice, notes, maxLength = 240) {
  const parts = [];
  const mainChoice = String(choice || '').trim();
  const extraLabel = extraChoiceLabel(extraChoice);
  const cleanNotes = String(notes || '').trim();

  if (mainChoice) parts.push(mainChoice);
  if (extraLabel) parts.push(extraLabel);
  if (cleanNotes) parts.push(`Nota: ${cleanNotes}`);

  return parts.join(' · ').slice(0, maxLength);
}

function parseStoredChoice(value) {
  const text = String(value || '').trim();
  if (!text) return { choice: '', extraChoice: '', notes: '' };

  const parsed = {
    choice: '',
    extraChoice: '',
    notes: ''
  };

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

function resolveExtraChoice({
  product,
  allowedChoices,
  allowedExtraChoices,
  requestedExtraChoice,
  rejectInvalid = true
}) {
  const extraChoice = String(requestedExtraChoice || '').trim();
  const validChoices =
    Array.isArray(allowedExtraChoices)
      ? allowedExtraChoices
      : allowedChoices;

  if (!extraChoice || !isQuesadillaProduct(product)) {
    return {
      extraChoice: '',
      unitExtra: 0
    };
  }

  if (!Array.isArray(validChoices) || !validChoices.includes(extraChoice)) {
    if (rejectInvalid) {
      throw new Error('El guisado extra de una quesadilla ya no está disponible');
    }

    return {
      extraChoice: '',
      unitExtra: 0
    };
  }

  return {
    extraChoice,
    unitExtra: QUESADILLA_EXTRA_PRICE
  };
}

module.exports = {
  QUESADILLA_EXTRA_PRICE,
  normalizeComparableText,
  isQuesadillaProduct,
  productGuisadoChoices,
  extraChoiceLabel,
  buildStoredChoice,
  parseStoredChoice,
  resolveExtraChoice
};
