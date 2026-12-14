# Brazil Customer List Cleaner for WhatsApp/CRM

Clean and validate a Brazilian customer list **you already have** — from a spreadsheet, CRM export or sign-up form — before importing it into your CRM or messaging tool.

No scraping, no login, no message sending, no paid APIs, no network calls. The Actor only processes the records you provide in the input.

*Limpeza e validação de lista de clientes do Brasil para WhatsApp/CRM. Resumo em português no final desta página.*

## What it does

For each record it returns one cleaned row with:

- **Name** trimmed and re-cased (`MARIA DA SILVA` → `Maria da Silva`).
- **Phone in E.164** (`+5511987654321`) plus national format `(11) 98765-4321`, accepting input with or without `+55`, trunk `0`, spaces and punctuation.
- **DDD → UF/state and macro-region** (e.g. DDD 85 → CE, Nordeste) for every assigned Brazilian area code; non-existent DDDs are rejected.
- **Mobile vs landline** detection, and a **missing 9th-digit suggestion**: an 8-digit mobile starting with 6–9 (e.g. `(85) 8765-4321`) is flagged and the corrected number (`+5585987654321`) is applied and exposed in `phoneSuggestedE164`.
- **Email syntax validation** plus **disposable-domain** flag (small built-in list: mailinator, yopmail, guerrillamail, …) and **role-account** flag (`contato@`, `vendas@`, `info@`, …). Syntax and lists only — **no DNS/MX lookup** is performed, so a syntactically valid email is not guaranteed to exist or receive mail.
- **CEP** formatted as `00000-000` with format validity (8 digits).
- **CPF/CNPJ check-digit validation**, type detected by length, including the alphanumeric CNPJ format. This checks the math of the check digits only; it does not query Receita Federal or confirm the document belongs to that person/company.
- **Duplicate detection** by normalised phone, email or document (union-find across all three keys). The first occurrence is canonical; later ones get `duplicate: true`, `duplicateOf` and a shared `duplicateGroup` id.
- **Opt-outs respected**: records flagged `optOut`/`descadastro` or with consent explicitly refused get status `opted_out` and **never** receive a WhatsApp link.
- **wa.me link** (`https://wa.me/55…`, with optional pre-filled message) generated only for valid, unique, opted-in **mobile** numbers. Landlines don't get a link.

### Honest limits — please read

- **A generated wa.me link does NOT mean the number exists or has a WhatsApp account.** This Actor performs no WhatsApp-existence check (that would require logging into WhatsApp, which it never does). It only formats the number into a link.
- Email validation is syntax + built-in lists only; there is **no MX/DNS lookup** and no mailbox-existence check.
- CPF/CNPJ validation is check-digit math only, not an official registry lookup.
- UF/region are inferred from the DDD, so they show where the number was registered, not necessarily where the customer lives now.
- A record is `valid` only if every field present is valid (a good phone with a broken email is `invalid`, with the reason listed) and it has at least a phone or an email. Warnings (disposable/role email, missing name, landline, applied 9th digit) do not invalidate a record.
- Maximum **10,000 records per run** (JSON + CSV combined). Extra records are truncated and the summary flags `truncated: true`.

## Input

Provide `records`, `csvText`, or both.

| Field | Description |
| --- | --- |
| **records** | JSON array of customer objects. PT/EN aliases accepted: `name`/`nome`/`cliente`, `phone`/`telefone`/`celular`/`whatsapp`/`fone`, `email`/`e-mail`, `cep`, `cpf`/`cnpj`/`documento`/`document`, `optOut`/`descadastro`, `consent`/`consentimento`. |
| **csvText** | CSV text with a header row. Comma or semicolon delimiter auto-detected (Brazilian Excel `;` works), quoted fields supported, PT/EN header aliases accepted. |
| **messageTemplate** | Optional text pre-filled in the wa.me link. `{name}` or `{nome}` is replaced by the customer's first name. |

### Example input (synthetic data)

```json
{
  "records": [
    { "nome": "MARIA EXEMPLO", "telefone": "(11) 98765-4321", "email": "maria.exemplo@exemplo.com.br", "cep": "01310100", "cpf": "111.444.777-35" },
    { "nome": "João Exemplo", "celular": "+55 85 8765-4321", "email": "contato@lojaexemplo.com.br" },
    { "nome": "Cliente Descadastrado", "whatsapp": "21987654321", "descadastro": "sim" }
  ],
  "messageTemplate": "Olá {name}, tudo bem? Aqui é da Loja Exemplo."
}
```

Or as CSV:

```csv
nome;telefone;email;cep;documento;descadastro
Maria Exemplo;(11) 98765-4321;maria@exemplo.com.br;01310100;111.444.777-35;
```

## Output

**Dataset**: one row per input record, downloadable as JSON/CSV/Excel:

```json
{
  "index": 0,
  "name": "Maria Exemplo",
  "phoneE164": "+5511987654321",
  "phoneNational": "(11) 98765-4321",
  "phoneValid": true,
  "ddd": "11", "uf": "SP", "region": "Sudeste",
  "phoneType": "mobile",
  "missingNinthDigit": false, "phoneSuggestedE164": null,
  "email": "maria.exemplo@exemplo.com.br",
  "emailValid": true, "emailDisposable": false, "emailRoleAccount": false,
  "cep": "01310-100", "cepValid": true,
  "document": "111.444.777-35", "documentType": "CPF", "documentValid": true,
  "optOut": false, "duplicate": false, "duplicateGroup": null, "duplicateOf": null,
  "status": "valid",
  "reasons": [], "warnings": [],
  "whatsappLink": "https://wa.me/5511987654321?text=Ol%C3%A1%20Maria%2C%20tudo%20bem%3F"
}
```

`status` is one of `valid`, `invalid`, `duplicate`, `opted_out` (priority in that reverse order: an opted-out duplicate is reported as `opted_out`). `reasons` and `warnings` are plain-language PT-BR explanations.

**Key-value store**: `SUMMARY` (also saved as `OUTPUT`) with totals, `countsByStatus`, duplicate/opt-out counts, an `invalidReasons` tally, truncation flag and `chargeableRecords`.

## Pricing

Pay per event: **US$2.00 per 1,000 valid records** (US$0.002 per `record-cleaned` event), plus the standard Actor start fee. A 5,000-record list with 4,200 valid unique customers costs about US$8.40.

**Invalid, duplicate and opted-out records are free.** Empty or unparseable input (no records, CSV without recognised headers) charges **zero**.

## Privacy / LGPD

- Only process lists **you collected yourself with a lawful basis/consent** (your customers, sign-ups, CRM). Do not use this Actor to clean purchased, scraped or third-party lists for unsolicited messaging — that can violate LGPD and WhatsApp's terms, and opted-out records must not be contacted.
- The Actor does not scrape, log into any account, send messages, or call external APIs. Your data stays in your own Apify run's dataset/key-value outputs.
- Consider deleting run outputs after importing the cleaned list into your CRM, and keep only the fields you need.

---

## Resumo em português

**Limpeza de lista de clientes do Brasil para WhatsApp/CRM.** Você cola a lista que já tem (JSON ou CSV do Excel, com `;`) e recebe cada cliente limpo e conferido:

- telefone no formato internacional `+55…`, com DDD, estado (UF) e região;
- celular ou fixo, e sugestão quando falta o nono dígito;
- e-mail conferido na sintaxe, com alerta de e-mail descartável ou genérico (`contato@`, `vendas@`) — sem consulta MX;
- CEP formatado e CPF/CNPJ conferidos pelos dígitos verificadores;
- duplicados marcados (vale a primeira ocorrência) e **descadastrados sem link**, para você não contatar quem pediu para sair;
- link `wa.me` pronto, com mensagem opcional usando `{nome}` — **o link não garante que o número tenha WhatsApp**; é só o número formatado.

Preço: **US$ 2,00 a cada 1.000 registros válidos**. Registro inválido, duplicado ou descadastrado **não é cobrado**, e lista vazia ou ilegível custa zero. Use só listas de clientes que você coletou com consentimento (LGPD); nada de lista comprada ou raspada.
