// Pure, deterministic validation helpers for Brazilian customer data.
// No network calls: no DNS/MX lookups, no WhatsApp-existence checks, no APIs.

// DDD -> UF (state). Covers every assigned Brazilian area code.
export const DDD_TO_UF = {
  11: 'SP', 12: 'SP', 13: 'SP', 14: 'SP', 15: 'SP', 16: 'SP', 17: 'SP', 18: 'SP', 19: 'SP',
  21: 'RJ', 22: 'RJ', 24: 'RJ',
  27: 'ES', 28: 'ES',
  31: 'MG', 32: 'MG', 33: 'MG', 34: 'MG', 35: 'MG', 37: 'MG', 38: 'MG',
  41: 'PR', 42: 'PR', 43: 'PR', 44: 'PR', 45: 'PR', 46: 'PR',
  47: 'SC', 48: 'SC', 49: 'SC',
  51: 'RS', 53: 'RS', 54: 'RS', 55: 'RS',
  61: 'DF', 62: 'GO', 63: 'TO', 64: 'GO', 65: 'MT', 66: 'MT', 67: 'MS', 68: 'AC', 69: 'RO',
  71: 'BA', 73: 'BA', 74: 'BA', 75: 'BA', 77: 'BA', 79: 'SE',
  81: 'PE', 82: 'AL', 83: 'PB', 84: 'RN', 85: 'CE', 86: 'PI', 87: 'PE', 88: 'CE', 89: 'PI',
  91: 'PA', 92: 'AM', 93: 'PA', 94: 'PA', 95: 'RR', 96: 'AP', 97: 'AM', 98: 'MA', 99: 'MA',
};

export const UF_TO_REGION = {
  AC: 'Norte', AP: 'Norte', AM: 'Norte', PA: 'Norte', RO: 'Norte', RR: 'Norte', TO: 'Norte',
  AL: 'Nordeste', BA: 'Nordeste', CE: 'Nordeste', MA: 'Nordeste', PB: 'Nordeste',
  PE: 'Nordeste', PI: 'Nordeste', RN: 'Nordeste', SE: 'Nordeste',
  DF: 'Centro-Oeste', GO: 'Centro-Oeste', MT: 'Centro-Oeste', MS: 'Centro-Oeste',
  ES: 'Sudeste', MG: 'Sudeste', RJ: 'Sudeste', SP: 'Sudeste',
  PR: 'Sul', RS: 'Sul', SC: 'Sul',
};

const onlyDigits = (value) => String(value ?? '').replace(/\D/g, '');

/**
 * Normalise a Brazilian phone number.
 * Accepts formats with or without +55, with trunk 0, punctuation or spaces.
 * An 8-digit subscriber number starting with 6-9 is treated as an old mobile
 * missing the 9th digit: the corrected number is returned in phoneE164 and
 * also exposed as phoneSuggestedE164 with missingNinthDigit = true.
 * This says nothing about whether the number exists or has WhatsApp.
 */
export function normalizePhone(raw) {
  const result = {
    present: raw !== undefined && raw !== null && String(raw).trim() !== '',
    valid: false,
    phoneE164: null,
    phoneNational: null,
    ddd: null,
    uf: null,
    region: null,
    phoneType: null, // 'mobile' | 'landline' | null
    missingNinthDigit: false,
    phoneSuggestedE164: null,
    reasons: [],
    warnings: [],
  };
  if (!result.present) return result;

  let digits = onlyDigits(raw);
  if (digits.startsWith('00')) digits = digits.slice(2); // international prefix
  // Trunk prefix: 0 + DDD + number (11 or 12 digits, not starting with 55).
  if (digits.startsWith('0') && (digits.length === 11 || digits.length === 12)) {
    digits = digits.slice(1);
  }

  let national;
  if (digits.length === 12 || digits.length === 13) {
    if (!digits.startsWith('55')) {
      result.reasons.push('Telefone com código de país diferente de +55 (não brasileiro)');
      return result;
    }
    national = digits.slice(2);
  } else if (digits.length === 10 || digits.length === 11) {
    national = digits;
  } else {
    result.reasons.push('Telefone com quantidade de dígitos inválida para o Brasil');
    return result;
  }

  const ddd = national.slice(0, 2);
  let subscriber = national.slice(2);
  const uf = DDD_TO_UF[Number(ddd)];
  if (!uf) {
    result.reasons.push(`DDD ${ddd} inexistente no Brasil`);
    return result;
  }
  result.ddd = ddd;
  result.uf = uf;
  result.region = UF_TO_REGION[uf] ?? null;

  if (subscriber.length === 9) {
    if (!subscriber.startsWith('9')) {
      result.reasons.push('Celular de 9 dígitos deve começar com 9');
      return result;
    }
    result.phoneType = 'mobile';
  } else if (subscriber.length === 8) {
    const first = subscriber[0];
    if (first >= '2' && first <= '5') {
      result.phoneType = 'landline';
    } else if (first >= '6' && first <= '9') {
      result.phoneType = 'mobile';
      result.missingNinthDigit = true;
      subscriber = `9${subscriber}`;
      result.phoneSuggestedE164 = `+55${ddd}${subscriber}`;
      result.warnings.push(
        `Celular sem o nono dígito; sugestão aplicada: +55 ${ddd} ${subscriber.slice(0, 5)}-${subscriber.slice(5)}`,
      );
    } else {
      result.reasons.push('Telefone de 8 dígitos começando com 0 ou 1 é inválido');
      return result;
    }
  } else {
    result.reasons.push('Telefone com quantidade de dígitos inválida para o Brasil');
    return result;
  }

  if (/^(\d)\1+$/.test(subscriber)) {
    result.reasons.push('Telefone com dígitos repetidos (provavelmente fictício)');
    result.phoneType = null;
    return result;
  }

  result.valid = true;
  result.phoneE164 = `+55${ddd}${subscriber}`;
  result.phoneNational = subscriber.length === 9
    ? `(${ddd}) ${subscriber.slice(0, 5)}-${subscriber.slice(5)}`
    : `(${ddd}) ${subscriber.slice(0, 4)}-${subscriber.slice(4)}`;
  return result;
}

// Small built-in list of well-known disposable/temporary email domains.
// Syntax/flag check only — no DNS or MX lookup is performed.
export const DISPOSABLE_DOMAINS = new Set([
  '10minutemail.com', 'disposablemail.com', 'emailondeck.com', 'fakeinbox.com',
  'getnada.com', 'guerrillamail.com', 'maildrop.cc', 'mailinator.com',
  'mohmal.com', 'sharklasers.com', 'temp-mail.org', 'tempmail.com',
  'throwaway.email', 'trashmail.com', 'yopmail.com',
]);

export const ROLE_LOCAL_PARTS = new Set([
  'admin', 'administracao', 'atendimento', 'comercial', 'contact', 'contato',
  'diretoria', 'empresa', 'financeiro', 'geral', 'hello', 'info', 'loja',
  'marketing', 'no-reply', 'noreply', 'office', 'pedidos', 'rh', 'sac',
  'sales', 'suporte', 'support', 'vendas',
]);

export function validateEmail(raw) {
  const result = {
    present: raw !== undefined && raw !== null && String(raw).trim() !== '',
    valid: false,
    email: null,
    disposable: false,
    roleAccount: false,
    reasons: [],
    warnings: [],
  };
  if (!result.present) return result;

  const email = String(raw).trim().toLowerCase();
  result.email = email;
  const syntaxOk = email.length <= 254
    && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)
    && !email.includes('..')
    && !email.startsWith('.')
    && !email.split('@')[0].endsWith('.');
  if (!syntaxOk) {
    result.reasons.push('E-mail com sintaxe inválida');
    return result;
  }
  result.valid = true;
  const [local, domain] = email.split('@');
  result.disposable = DISPOSABLE_DOMAINS.has(domain);
  if (result.disposable) result.warnings.push('E-mail de domínio descartável/temporário');
  result.roleAccount = ROLE_LOCAL_PARTS.has(local.split(/[.+_-]/)[0]) || ROLE_LOCAL_PARTS.has(local);
  if (result.roleAccount) result.warnings.push('E-mail genérico da empresa (contato/vendas/info etc.), não pessoal');
  return result;
}

export function validateCep(raw) {
  const result = {
    present: raw !== undefined && raw !== null && String(raw).trim() !== '',
    valid: false,
    cep: null,
    reasons: [],
    warnings: [],
  };
  if (!result.present) return result;
  const digits = onlyDigits(raw);
  if (digits.length !== 8 || /^(\d)\1{7}$/.test(digits)) {
    result.reasons.push('CEP inválido (esperado 8 dígitos, formato 00000-000)');
    return result;
  }
  result.valid = true;
  result.cep = `${digits.slice(0, 5)}-${digits.slice(5)}`;
  return result;
}

function cpfCheckDigitsOk(digits) {
  if (/^(\d)\1{10}$/.test(digits)) return false;
  const d = [...digits].map(Number);
  for (const length of [9, 10]) {
    const sum = d.slice(0, length).reduce((acc, n, i) => acc + n * (length + 1 - i), 0);
    const rest = (sum * 10) % 11;
    if ((rest === 10 ? 0 : rest) !== d[length]) return false;
  }
  return true;
}

// CNPJ check digits. Supports the alphanumeric CNPJ (12 alphanumeric chars +
// 2 numeric check digits) as well as the classic numeric format: each char
// counts as charCode - 48 ('0'-'9' -> 0-9, 'A' -> 17, ...).
function cnpjCheckDigitsOk(value) {
  if (/^(.)\1{13}$/.test(value)) return false;
  if (!/^\d{2}$/.test(value.slice(12))) return false;
  const values = [...value].map((c) => c.charCodeAt(0) - 48);
  const weights = [
    [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
    [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
  ];
  for (let k = 0; k < 2; k += 1) {
    const sum = weights[k].reduce((acc, w, i) => acc + values[i] * w, 0);
    const rest = sum % 11;
    if ((rest < 2 ? 0 : 11 - rest) !== values[12 + k]) return false;
  }
  return true;
}

export function validateDocument(raw) {
  const result = {
    present: raw !== undefined && raw !== null && String(raw).trim() !== '',
    valid: false,
    document: null, // formatted
    documentDigits: null, // unformatted, for duplicate detection
    documentType: null, // 'CPF' | 'CNPJ' | null
    reasons: [],
    warnings: [],
  };
  if (!result.present) return result;

  const cleaned = String(raw).toUpperCase().replace(/[^0-9A-Z]/g, '');
  result.documentDigits = cleaned;

  if (cleaned.length === 11 && /^\d{11}$/.test(cleaned)) {
    result.documentType = 'CPF';
    result.document = `${cleaned.slice(0, 3)}.${cleaned.slice(3, 6)}.${cleaned.slice(6, 9)}-${cleaned.slice(9)}`;
    result.valid = cpfCheckDigitsOk(cleaned);
    if (!result.valid) result.reasons.push('CPF com dígitos verificadores inválidos');
  } else if (cleaned.length === 14) {
    result.documentType = 'CNPJ';
    result.document = `${cleaned.slice(0, 2)}.${cleaned.slice(2, 5)}.${cleaned.slice(5, 8)}/${cleaned.slice(8, 12)}-${cleaned.slice(12)}`;
    result.valid = cnpjCheckDigitsOk(cleaned);
    if (!result.valid) result.reasons.push('CNPJ com dígitos verificadores inválidos');
  } else {
    result.reasons.push('Documento inválido (esperado CPF de 11 dígitos ou CNPJ de 14 caracteres)');
  }
  return result;
}

const NAME_PARTICLES = new Set(['da', 'das', 'de', 'do', 'dos', 'e']);

export function cleanName(raw) {
  if (raw === undefined || raw === null) return null;
  const collapsed = String(raw).trim().replace(/\s+/g, ' ');
  if (!collapsed) return null;
  // Only re-case names that arrive ALL UPPER or all lower; preserve mixed case.
  if (collapsed !== collapsed.toUpperCase() && collapsed !== collapsed.toLowerCase()) {
    return collapsed;
  }
  return collapsed
    .toLowerCase()
    .split(' ')
    .map((word, i) => (i > 0 && NAME_PARTICLES.has(word)
      ? word
      : word.replace(/(^|[-'])(\p{L})/gu, (_, sep, ch) => sep + ch.toUpperCase())))
    .join(' ');
}
