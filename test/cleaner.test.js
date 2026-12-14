import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanCustomerList, MAX_RECORDS } from '../src/cleaner.js';

test('valid mobile record: cleaned, wa.me link with template, chargeable', () => {
  const { rows, summary } = cleanCustomerList({
    records: [{ nome: 'MARIA EXEMPLO', telefone: '(11) 98765-4321', email: 'maria@exemplo.com.br' }],
    messageTemplate: 'Olá {nome}, tudo bem?',
  });
  assert.equal(rows[0].status, 'valid');
  assert.equal(rows[0].name, 'Maria Exemplo');
  assert.equal(rows[0].phoneE164, '+5511987654321');
  assert.equal(rows[0].whatsappLink, 'https://wa.me/5511987654321?text=Ol%C3%A1%20Maria%2C%20tudo%20bem%3F');
  assert.equal(summary.chargeableRecords, 1);
  assert.equal(summary.chargeEvent, 'record-cleaned');
});

test('PT/EN aliases are tolerated', () => {
  const { rows } = cleanCustomerList({
    records: [
      { name: 'Ana', whatsapp: '11987654321', 'e-mail': 'ana@exemplo.com', documento: '11144477735' },
      { cliente: 'Loja Exemplo', celular: '4132221234', documento: '11222333000181' },
    ],
  });
  assert.equal(rows[0].status, 'valid');
  assert.equal(rows[0].documentType, 'CPF');
  assert.equal(rows[1].status, 'valid');
  assert.equal(rows[1].documentType, 'CNPJ');
  assert.equal(rows[1].phoneType, 'landline');
  assert.equal(rows[1].whatsappLink, null); // landline: no wa.me link
});

test('invalid fields make the record invalid, free, with PT-BR reasons', () => {
  const { rows, summary } = cleanCustomerList({
    records: [
      { nome: 'Sem Contato' },
      { nome: 'Fone Ruim', telefone: '123', email: 'ok@exemplo.com' },
      { nome: 'Email Ruim', telefone: '11987654321', email: 'nao-e-email' },
      { nome: 'Doc Ruim', telefone: '21987654321', cpf: '111.444.777-36' },
      { nome: 'Cep Ruim', telefone: '31987654321', cep: '123' },
    ],
  });
  assert.ok(rows.every((r) => r.status === 'invalid'));
  assert.ok(rows.every((r) => r.whatsappLink === null));
  assert.equal(summary.chargeableRecords, 0);
  assert.match(rows[0].reasons[0], /Sem telefone nem e-mail/);
  assert.ok(Object.keys(summary.invalidReasons).length >= 4);
});

test('duplicates by phone, email and document; first occurrence canonical', () => {
  const { rows, summary } = cleanCustomerList({
    records: [
      { nome: 'Maria', telefone: '(11) 98765-4321', email: 'maria@exemplo.com', cpf: '111.444.777-35' },
      { nome: 'Maria de novo', telefone: '+5511987654321' }, // same phone
      { nome: 'Outra', telefone: '21987654321', email: 'MARIA@exemplo.com' }, // same email
      { nome: 'Terceira', telefone: '31987654321', documento: '11144477735' }, // same document
      { nome: 'Única', telefone: '41987654321' },
    ],
  });
  assert.equal(rows[0].status, 'valid');
  assert.equal(rows[0].duplicate, false);
  for (const i of [1, 2, 3]) {
    assert.equal(rows[i].status, 'duplicate', `row ${i}`);
    assert.equal(rows[i].duplicate, true);
    assert.equal(rows[i].duplicateOf, 0);
    assert.equal(rows[i].duplicateGroup, rows[0].duplicateGroup);
    assert.equal(rows[i].whatsappLink, null);
  }
  assert.equal(rows[4].status, 'valid');
  assert.equal(rows[4].duplicateGroup, null);
  assert.equal(summary.duplicates, 3);
  assert.equal(summary.chargeableRecords, 2); // duplicates are free
});

test('opt-out: no link, status opted_out, not charged (flag and consent)', () => {
  const { rows, summary } = cleanCustomerList({
    records: [
      { nome: 'Saiu', telefone: '11987654321', descadastro: 'sim' },
      { nome: 'Sem Consentimento', telefone: '21987654321', consentimento: 'não' },
      { nome: 'Ok', telefone: '31987654321', consentimento: 'sim' },
      { nome: 'Flag', telefone: '41987654321', optOut: true },
    ],
  });
  assert.deepEqual(rows.map((r) => r.status), ['opted_out', 'opted_out', 'valid', 'opted_out']);
  assert.ok(rows.filter((r) => r.status === 'opted_out').every((r) => r.whatsappLink === null));
  assert.equal(summary.optedOut, 3);
  assert.equal(summary.chargeableRecords, 1);
});

test('chargeable count: only valid unique records are charged', () => {
  const { summary } = cleanCustomerList({
    records: [
      { nome: 'A', telefone: '11987654321' },
      { nome: 'B', telefone: '21987654321' },
      { nome: 'A dup', telefone: '11987654321' },
      { nome: 'C', telefone: 'invalido' },
      { nome: 'D', telefone: '31987654321', optOut: true },
    ],
  });
  assert.deepEqual(summary.countsByStatus, { valid: 2, invalid: 1, duplicate: 1, opted_out: 1 });
  assert.equal(summary.total, 5);
  assert.equal(summary.chargeableRecords, 2);
  assert.equal(summary.estimatedChargeUsd, 0.004);
});

test('empty and unparseable input: zero rows, zero charge', () => {
  for (const input of [{}, { records: [] }, { csvText: '' }, { csvText: 'lixo sem cabecalho' }, undefined]) {
    const { rows, summary } = cleanCustomerList(input);
    assert.equal(rows.length, 0);
    assert.equal(summary.chargeableRecords, 0);
    assert.equal(summary.estimatedChargeUsd, 0);
  }
});

test('records and csvText can be combined', () => {
  const { rows, summary } = cleanCustomerList({
    records: [{ nome: 'Do JSON', telefone: '11987654321' }],
    csvText: 'nome;telefone\nDo CSV;21987654321',
  });
  assert.equal(rows.length, 2);
  assert.equal(summary.chargeableRecords, 2);
});

test('cap: input beyond 10,000 records is truncated and flagged', () => {
  const records = Array.from({ length: MAX_RECORDS + 5 }, (_, i) => ({
    nome: `Cliente ${i}`,
    telefone: `119${String(10000000 + i)}`,
  }));
  const { rows, summary } = cleanCustomerList({ records });
  assert.equal(rows.length, MAX_RECORDS);
  assert.equal(summary.inputCount, MAX_RECORDS + 5);
  assert.equal(summary.truncated, true);
  assert.match(summary.warnings[0], /truncada/);
});

test('warnings do not invalidate: disposable/role email, missing name', () => {
  const { rows } = cleanCustomerList({
    records: [
      { telefone: '11987654321', email: 'x@mailinator.com' },
      { nome: 'Loja', telefone: '21987654321', email: 'vendas@lojaexemplo.com.br' },
    ],
  });
  assert.equal(rows[0].status, 'valid');
  assert.equal(rows[0].emailDisposable, true);
  assert.ok(rows[0].warnings.length >= 2); // disposable + missing name
  assert.equal(rows[1].status, 'valid');
  assert.equal(rows[1].emailRoleAccount, true);
});

test('deterministic: same input gives same output', () => {
  const input = { records: [{ nome: 'Maria', telefone: '11987654321' }] };
  assert.deepEqual(cleanCustomerList(input), cleanCustomerList(input));
});
