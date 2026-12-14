import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanName, normalizePhone, validateCep, validateDocument, validateEmail,
} from '../src/validate.js';

test('phone: mobile with +55 and punctuation normalises to E.164', () => {
  const p = normalizePhone('+55 (11) 98765-4321');
  assert.equal(p.valid, true);
  assert.equal(p.phoneE164, '+5511987654321');
  assert.equal(p.phoneNational, '(11) 98765-4321');
  assert.equal(p.ddd, '11');
  assert.equal(p.uf, 'SP');
  assert.equal(p.region, 'Sudeste');
  assert.equal(p.phoneType, 'mobile');
  assert.equal(p.missingNinthDigit, false);
});

test('phone: mobile without country code assumes Brazil', () => {
  const p = normalizePhone('85 98765-4321');
  assert.equal(p.valid, true);
  assert.equal(p.phoneE164, '+5585987654321');
  assert.equal(p.uf, 'CE');
  assert.equal(p.region, 'Nordeste');
});

test('phone: trunk 0 prefix is stripped', () => {
  const p = normalizePhone('011 98765-4321');
  assert.equal(p.valid, true);
  assert.equal(p.phoneE164, '+5511987654321');
});

test('phone: landline detected (8 digits starting 2-5)', () => {
  const p = normalizePhone('(41) 3222-1234');
  assert.equal(p.valid, true);
  assert.equal(p.phoneType, 'landline');
  assert.equal(p.phoneE164, '+554132221234');
  assert.equal(p.uf, 'PR');
  assert.equal(p.region, 'Sul');
});

test('phone: 8-digit mobile missing 9th digit gets suggestion applied', () => {
  const p = normalizePhone('(85) 8765-4321');
  assert.equal(p.valid, true);
  assert.equal(p.phoneType, 'mobile');
  assert.equal(p.missingNinthDigit, true);
  assert.equal(p.phoneSuggestedE164, '+5585987654321');
  assert.equal(p.phoneE164, '+5585987654321');
  assert.match(p.warnings[0], /nono dígito/);
});

test('phone: invalid DDD, foreign code and bad lengths are rejected', () => {
  assert.equal(normalizePhone('(20) 98765-4321').valid, false);
  assert.match(normalizePhone('(20) 98765-4321').reasons[0], /DDD 20/);
  assert.equal(normalizePhone('+1 415 555 0132').valid, false);
  assert.equal(normalizePhone('12345').valid, false);
  assert.equal(normalizePhone('(11) 18765-4321').valid, false); // 9 digits not starting 9
  assert.equal(normalizePhone('').present, false);
});

test('email: syntax, disposable and role flags (no network)', () => {
  const ok = validateEmail(' Maria.Exemplo@Exemplo.com.br ');
  assert.equal(ok.valid, true);
  assert.equal(ok.email, 'maria.exemplo@exemplo.com.br');
  assert.equal(ok.disposable, false);
  assert.equal(ok.roleAccount, false);

  assert.equal(validateEmail('sem-arroba.com').valid, false);
  assert.equal(validateEmail('a@b').valid, false);
  assert.equal(validateEmail('a..b@exemplo.com').valid, false);

  const disp = validateEmail('teste@mailinator.com');
  assert.equal(disp.valid, true);
  assert.equal(disp.disposable, true);

  for (const role of ['contato@loja.com.br', 'vendas@loja.com.br', 'info@loja.com']) {
    assert.equal(validateEmail(role).roleAccount, true, role);
  }
});

test('cep: formatting and validity', () => {
  assert.deepEqual(
    (({ valid, cep }) => ({ valid, cep }))(validateCep('01310100')),
    { valid: true, cep: '01310-100' },
  );
  assert.equal(validateCep('01310-100').valid, true);
  assert.equal(validateCep('0131').valid, false);
  assert.equal(validateCep('00000000').valid, false);
  assert.equal(validateCep('').present, false);
});

test('document: CPF valid and invalid check digits', () => {
  const ok = validateDocument('111.444.777-35'); // known synthetic valid CPF
  assert.equal(ok.documentType, 'CPF');
  assert.equal(ok.valid, true);
  assert.equal(ok.document, '111.444.777-35');
  assert.equal(validateDocument('11144477735').valid, true);
  assert.equal(validateDocument('111.444.777-36').valid, false);
  assert.equal(validateDocument('111.111.111-11').valid, false);
});

test('document: CNPJ valid and invalid check digits', () => {
  const ok = validateDocument('11.222.333/0001-81'); // known synthetic valid CNPJ
  assert.equal(ok.documentType, 'CNPJ');
  assert.equal(ok.valid, true);
  assert.equal(ok.document, '11.222.333/0001-81');
  assert.equal(validateDocument('11.222.333/0001-82').valid, false);
  assert.equal(validateDocument('123').valid, false);
});

test('document: alphanumeric CNPJ check digits', () => {
  assert.equal(validateDocument('12.ABC.345/01DE-35').valid, true);
  assert.equal(validateDocument('12.ABC.345/01DE-36').valid, false);
});

test('name: trims, collapses spaces and re-cases shouting names', () => {
  assert.equal(cleanName('  MARIA   DA  SILVA '), 'Maria da Silva');
  assert.equal(cleanName('joão santos'), 'João Santos');
  assert.equal(cleanName('Ana Paula'), 'Ana Paula');
  assert.equal(cleanName('   '), null);
});
