// Main pure logic: clean/validate a Brazilian customer list.
// Deterministic, no network, no scraping, no login, no message sending.
// A generated wa.me link only means "this number is formatted for a link";
// it does NOT mean the number exists or has a WhatsApp account.

import { parseCsv } from './csv.js';
import {
  cleanName, normalizePhone, validateCep, validateDocument, validateEmail,
} from './validate.js';

export const MAX_RECORDS = 10000;
export const CHARGE_EVENT = 'record-cleaned';
export const PRICE_PER_RECORD_USD = 0.002; // US$2.00 per 1,000 valid records

// Field aliases (PT/EN). Keys are normalised: lower-case, accents removed,
// non-alphanumerics removed, so "E-mail", "e_mail" and "email" all match.
const FIELD_ALIASES = {
  name: ['name', 'nome', 'nomecompleto', 'fullname', 'cliente', 'customer', 'razaosocial'],
  phone: ['phone', 'telefone', 'celular', 'whatsapp', 'fone', 'mobile', 'telephone', 'numero', 'number', 'contatotelefone'],
  email: ['email', 'correioeletronico'],
  cep: ['cep', 'zipcode', 'codigopostal', 'postalcode'],
  document: ['cpf', 'cnpj', 'documento', 'document', 'cpfcnpj', 'doc'],
  optOut: ['optout', 'descadastro', 'descadastrado', 'unsubscribe', 'unsubscribed', 'sair', 'remover'],
  consent: ['consent', 'consentimento', 'optin', 'autorizacao', 'aceita', 'aceitou'],
};
const ALIAS_TO_FIELD = new Map(
  Object.entries(FIELD_ALIASES).flatMap(([field, aliases]) => aliases.map((a) => [a, field])),
);

function normalizeKey(key) {
  return String(key).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Map a raw record (any PT/EN aliases) to canonical fields. */
export function normalizeRecord(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [key, value] of Object.entries(raw)) {
    const field = ALIAS_TO_FIELD.get(normalizeKey(key));
    if (field && (out[field] === undefined || out[field] === '' || out[field] === null)) {
      out[field] = value;
    }
  }
  return out;
}

const TRUTHY = new Set(['true', 'sim', 's', 'yes', 'y', '1', 'x', 'descadastrado', 'optout', 'opt-out']);
const FALSY = new Set(['false', 'nao', 'n', 'no', '0', '']);

function isTruthy(value) {
  if (value === true || value === 1) return true;
  return typeof value === 'string' && TRUTHY.has(value.trim().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
}

function isExplicitlyFalse(value) {
  if (value === false || value === 0) return true;
  return typeof value === 'string' && value.trim() !== '' && FALSY.has(value.trim().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
}

/** Opted out if an opt-out flag is truthy or consent was explicitly refused. */
export function isOptedOut(record) {
  return isTruthy(record.optOut) || isExplicitlyFalse(record.consent);
}

function buildWhatsappLink(phoneE164, name, messageTemplate) {
  const digits = phoneE164.replace(/\D/g, '');
  const base = `https://wa.me/${digits}`;
  const template = typeof messageTemplate === 'string' ? messageTemplate.trim() : '';
  if (!template) return base;
  const firstName = name ? name.split(' ')[0] : '';
  const text = template
    .replaceAll('{name}', firstName)
    .replaceAll('{nome}', firstName)
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.!?])/g, '$1')
    .trim();
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

/**
 * Clean a customer list.
 * Input: { records?: object[], csvText?: string, messageTemplate?: string }
 * Records beyond MAX_RECORDS are truncated and flagged in the summary.
 * Returns { rows, summary }. summary.chargeableRecords counts only valid,
 * unique, non-opted-out records (invalid/duplicate/opted-out are free;
 * empty or unparseable input charges zero).
 */
export function cleanCustomerList(input = {}) {
  const warnings = [];
  let rawRecords = [];

  if (Array.isArray(input.records)) rawRecords.push(...input.records);
  if (typeof input.csvText === 'string' && input.csvText.trim() !== '') {
    const { records: csvRecords, headers } = parseCsv(input.csvText);
    const recognised = headers.some((h) => ALIAS_TO_FIELD.has(normalizeKey(h)));
    if (!recognised) {
      warnings.push('CSV sem cabeçalhos reconhecidos (nome/telefone/e-mail/cep/documento); linhas do CSV ignoradas');
    } else {
      rawRecords.push(...csvRecords);
    }
  }

  const inputCount = rawRecords.length;
  const truncated = inputCount > MAX_RECORDS;
  if (truncated) {
    rawRecords = rawRecords.slice(0, MAX_RECORDS);
    warnings.push(`Lista truncada no limite de ${MAX_RECORDS} registros por execução (${inputCount} recebidos)`);
  }

  const rows = rawRecords.map((raw, index) => {
    const record = normalizeRecord(raw);
    const name = cleanName(record.name);
    const phone = normalizePhone(record.phone);
    const email = validateEmail(record.email);
    const cep = validateCep(record.cep);
    const doc = validateDocument(record.document);
    const optOut = isOptedOut(record);

    const reasons = [...phone.reasons, ...email.reasons, ...cep.reasons, ...doc.reasons];
    const rowWarnings = [...phone.warnings, ...email.warnings];
    if (!name) rowWarnings.push('Nome ausente');
    if (!phone.present && !email.present) reasons.push('Sem telefone nem e-mail');
    if (phone.valid && phone.phoneType === 'landline') {
      rowWarnings.push('Telefone fixo: link wa.me não gerado (apenas celular)');
    }

    return {
      index,
      name,
      phoneE164: phone.phoneE164,
      phoneNational: phone.phoneNational,
      phoneValid: phone.valid,
      ddd: phone.ddd,
      uf: phone.uf,
      region: phone.region,
      phoneType: phone.phoneType,
      missingNinthDigit: phone.missingNinthDigit,
      phoneSuggestedE164: phone.phoneSuggestedE164,
      email: email.email,
      emailValid: email.valid,
      emailDisposable: email.disposable,
      emailRoleAccount: email.roleAccount,
      cep: cep.cep,
      cepValid: cep.valid,
      document: doc.document,
      documentType: doc.documentType,
      documentValid: doc.valid,
      optOut,
      duplicate: false,
      duplicateGroup: null,
      duplicateOf: null,
      status: null, // filled below: valid | invalid | duplicate | opted_out
      reasons,
      warnings: rowWarnings,
      whatsappLink: null,
      _keys: [
        phone.valid ? `phone:${phone.phoneE164}` : null,
        email.valid ? `email:${email.email}` : null,
        doc.documentDigits && (doc.documentDigits.length === 11 || doc.documentDigits.length === 14)
          ? `doc:${doc.documentDigits}` : null,
      ].filter(Boolean),
    };
  });

  // Duplicate detection (union-find over shared phone/e-mail/document).
  // First occurrence in each group is the canonical record.
  const parent = rows.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const keyOwner = new Map();
  rows.forEach((row, i) => {
    for (const key of row._keys) {
      if (keyOwner.has(key)) {
        const a = find(i); const b = find(keyOwner.get(key));
        if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
      } else keyOwner.set(key, i);
    }
  });
  const groupSizes = new Map();
  rows.forEach((_, i) => groupSizes.set(find(i), (groupSizes.get(find(i)) ?? 0) + 1));
  rows.forEach((row, i) => {
    const canonical = find(i);
    if (groupSizes.get(canonical) > 1) {
      row.duplicateGroup = `group-${canonical + 1}`;
      if (i !== canonical) {
        row.duplicate = true;
        row.duplicateOf = canonical;
        row.reasons.push(`Duplicado do registro ${canonical + 1} (mesmo telefone, e-mail ou documento)`);
      }
    }
  });

  // Status priority: opted_out > duplicate > invalid > valid.
  for (const row of rows) {
    if (row.optOut) {
      row.status = 'opted_out';
      row.reasons.push('Descadastrado/sem consentimento: não contatar');
    } else if (row.duplicate) {
      row.status = 'duplicate';
    } else if (row.reasons.length > 0) {
      row.status = 'invalid';
    } else {
      row.status = 'valid';
    }
    // wa.me link only for valid, unique, opted-in mobile numbers.
    // Link generation only — this does not verify a WhatsApp account exists.
    if (row.status === 'valid' && row.phoneValid && row.phoneType === 'mobile') {
      row.whatsappLink = buildWhatsappLink(row.phoneE164, row.name, input.messageTemplate);
    }
    delete row._keys;
  }

  const countsByStatus = { valid: 0, invalid: 0, duplicate: 0, opted_out: 0 };
  const invalidReasons = {};
  for (const row of rows) {
    countsByStatus[row.status] += 1;
    if (row.status === 'invalid') {
      for (const reason of row.reasons) invalidReasons[reason] = (invalidReasons[reason] ?? 0) + 1;
    }
  }

  const summary = {
    total: rows.length,
    inputCount,
    processedCount: rows.length,
    truncated,
    maxRecords: MAX_RECORDS,
    countsByStatus,
    valid: countsByStatus.valid,
    invalid: countsByStatus.invalid,
    duplicates: countsByStatus.duplicate,
    optedOut: countsByStatus.opted_out,
    invalidReasons,
    chargeableRecords: countsByStatus.valid,
    chargeEvent: CHARGE_EVENT,
    pricePerRecordUsd: PRICE_PER_RECORD_USD,
    estimatedChargeUsd: Number((countsByStatus.valid * PRICE_PER_RECORD_USD).toFixed(4)),
    warnings,
    note: 'whatsappLink é apenas um link wa.me gerado a partir do número formatado; '
      + 'não confirma que o número existe ou tem WhatsApp. E-mail é validado só por '
      + 'sintaxe e listas internas (sem consulta DNS/MX).',
  };

  return { rows, summary };
}
