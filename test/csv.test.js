import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv } from '../src/csv.js';
import { cleanCustomerList } from '../src/cleaner.js';

test('csv: semicolon delimiter with quoted fields (Brazilian Excel style)', () => {
  const csv = 'nome;telefone;email;obs\n'
    + '"Silva; Maria";(11) 98765-4321;maria@exemplo.com.br;"disse ""oi"""\n'
    + 'João Exemplo;85 8765-4321;joao@exemplo.com.br;';
  const { records, delimiter } = parseCsv(csv);
  assert.equal(delimiter, ';');
  assert.equal(records.length, 2);
  assert.equal(records[0].nome, 'Silva; Maria');
  assert.equal(records[0].obs, 'disse "oi"');
});

test('csv: comma delimiter and CRLF', () => {
  const { records, delimiter } = parseCsv('name,phone\r\nAna Exemplo,11987654321\r\n');
  assert.equal(delimiter, ',');
  assert.equal(records[0].name, 'Ana Exemplo');
});

test('csv: quoted field with embedded newline', () => {
  const { records } = parseCsv('nome;telefone\n"Maria\nSilva";11987654321');
  assert.equal(records.length, 1);
  assert.equal(records[0].nome, 'Maria\nSilva');
});

test('csv: PT headers feed the cleaner end to end', () => {
  const csvText = 'nome;celular;e-mail;cep;documento;descadastro\n'
    + 'Maria Exemplo;(11) 98765-4321;maria@exemplo.com.br;01310100;111.444.777-35;\n'
    + 'João Exemplo;21987654321;joao@exemplo.com.br;;;sim';
  const { rows, summary } = cleanCustomerList({ csvText });
  assert.equal(rows[0].status, 'valid');
  assert.equal(rows[0].cep, '01310-100');
  assert.equal(rows[0].documentValid, true);
  assert.equal(rows[1].status, 'opted_out');
  assert.equal(rows[1].whatsappLink, null);
  assert.equal(summary.chargeableRecords, 1);
});

test('csv: unrecognised headers are ignored with a warning, zero charge', () => {
  const { rows, summary } = cleanCustomerList({ csvText: 'foo;bar\n1;2\n3;4' });
  assert.equal(rows.length, 0);
  assert.equal(summary.chargeableRecords, 0);
  assert.match(summary.warnings[0], /cabeçalhos reconhecidos/);
});

test('csv: empty text parses to zero records', () => {
  assert.equal(parseCsv('').records.length, 0);
  assert.equal(parseCsv('   \n ').records.length, 0);
});
