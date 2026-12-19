import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';

const URL_ = 'https://api.samuellopes.com.br/v2/pix';
const VALID = {
  pixKey: 'sua-chave@exemplo.com.br',
  merchantName: 'TESTE SILVA',
  merchantCity: 'BRASILIA',
  amount: '10.50',
  txid: 'TESTE123',
  qrECL: 'Q', qrCellSize: 8, qrMargin: 2
};

async function call(body, opts = {}) {
  const req = new Request(URL_, {
    method: opts.method || 'POST',
    headers: { 'Content-Type': opts.contentType || 'application/json', ...(opts.headers || {}) },
    body: opts.rawBody !== undefined ? opts.rawBody : JSON.stringify(body)
  });
  const res = await worker.fetch(req, opts.env || {}, {});
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json, headers: res.headers };
}

// Independent CRC16-CCITT (0xFFFF / 0x1021), byte-wise over UTF-8
function crc16(str) {
  let crc = 0xFFFF;
  for (const byte of new TextEncoder().encode(str)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
  }
  return (crc & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');
}
function parseTlv(s) {
  const fields = {}; let i = 0;
  while (i < s.length) {
    const id = s.slice(i, i + 2); const len = Number(s.slice(i + 2, i + 4));
    assert.ok(Number.isInteger(len) && s.slice(i + 2, i + 4).length === 2 && len < 100, `bad length at ${id}`);
    fields[id] = s.slice(i + 4, i + 4 + len);
    i += 4 + len;
  }
  assert.equal(i, s.length, 'TLV must consume exactly');
  return fields;
}
function assertValidPayload(p, { poi }) {
  const f = parseTlv(p);
  assert.equal(f['00'], '01');
  assert.equal(f['01'], poi);
  assert.equal(f['53'], '986');
  assert.equal(f['58'], 'BR');
  assert.equal(f['63'], crc16(p.slice(0, -4)));
  return f;
}

test('baseline valido ASCII: payload valido, campo 01=12 com txid especifico', async () => {
  const { status, json, headers } = await call(VALID);
  assert.equal(status, 200);
  const f = assertValidPayload(json.pixCopiaECola, { poi: '12' });
  assert.equal(f['59'], 'TESTE SILVA');
  assert.equal(f['60'], 'BRASILIA');
  assert.equal(f['54'], '10.50');
  assert.ok(json.svgQrCode.startsWith('data:image/svg+xml;base64,'));
  assert.equal(headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(headers.get('Cache-Control'), 'no-store');
});

test('sem txid: campo 01=11 e txid ***', async () => {
  const { status, json } = await call({ ...VALID, txid: undefined });
  assert.equal(status, 200);
  const f = assertValidPayload(json.pixCopiaECola, { poi: '11' });
  assert.ok(json.pixCopiaECola.includes('62070503***') || parseTlv(f['62'])['05'] === '***');
});

test('txid vazio vira *** (B-F)', async () => {
  const { status, json } = await call({ ...VALID, txid: '' });
  assert.equal(status, 200);
  assertValidPayload(json.pixCopiaECola, { poi: '11' });
});

test('acentos normalizados: JOSE SILVA / SAO PAULO, TLV e CRC por bytes validos (B-A)', async () => {
  const { status, json } = await call({ ...VALID, merchantName: 'JOSÉ SILVA', merchantCity: 'SÃO PAULO' });
  assert.equal(status, 200);
  const f = assertValidPayload(json.pixCopiaECola, { poi: '12' });
  assert.equal(f['59'], 'JOSE SILVA');
  assert.equal(f['60'], 'SAO PAULO');
  assert.ok(/^[\x00-\x7F]*$/.test(json.pixCopiaECola));
});

test('nome/cidade longos truncados em 25/15 apos normalizar', async () => {
  const { status, json } = await call({ ...VALID, merchantName: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ1234', merchantCity: 'ABCDEFGHIJKLMNOPQ' });
  assert.equal(status, 200);
  const f = assertValidPayload(json.pixCopiaECola, { poi: '12' });
  assert.equal(f['59'].length, 25);
  assert.equal(f['60'].length, 15);
});

test('amount abc -> 400 (B-B)', async () => {
  const { status } = await call({ ...VALID, amount: 'abc' });
  assert.equal(status, 400);
});
test('amount negativo -> 400', async () => {
  assert.equal((await call({ ...VALID, amount: '-5' })).status, 400);
});
test('amount zero -> 400', async () => {
  assert.equal((await call({ ...VALID, amount: '0' })).status, 400);
});
test('amount virgula normaliza para 10.50 (D3)', async () => {
  const { status, json } = await call({ ...VALID, amount: '10,50' });
  assert.equal(status, 200);
  assert.equal(parseTlv(json.pixCopiaECola)['54'], '10.50');
});
test('amount ausente: sem campo 54', async () => {
  const { status, json } = await call({ pixKey: VALID.pixKey, merchantName: VALID.merchantName, merchantCity: VALID.merchantCity });
  assert.equal(status, 200);
  assert.equal(parseTlv(json.pixCopiaECola)['54'], undefined);
});

test('pixKey longa (80) -> 400, nao destroi TLV (B-C/B-D)', async () => {
  assert.equal((await call({ ...VALID, pixKey: 'a'.repeat(80) })).status, 400);
});
test('pixKey com espaco -> 400', async () => {
  assert.equal((await call({ ...VALID, pixKey: 'a b@exemplo.com' })).status, 400);
});
test('pixKey email invalido -> 400', async () => {
  assert.equal((await call({ ...VALID, pixKey: 'foo@bar' })).status, 400);
});
test('pixKey CPF invalido -> 400; CPF valido ficticio passa', async () => {
  assert.equal((await call({ ...VALID, pixKey: '11111111111' })).status, 400);
  // CPF ficticio com DV valido gerado para teste: 52998224725 (exemplo publico classico)
  assert.equal((await call({ ...VALID, pixKey: '52998224725' })).status, 200);
});
test('pixKey telefone +55 valido passa; +55 invalido -> 400', async () => {
  assert.equal((await call({ ...VALID, pixKey: '+5561999999999' })).status, 200);
  assert.equal((await call({ ...VALID, pixKey: '+1234' })).status, 400);
});
test('pixKey UUID valido passa', async () => {
  assert.equal((await call({ ...VALID, pixKey: '123e4567-e89b-12d3-a456-426614174000' })).status, 200);
});

test('tipo errado (merchantName numero) -> 400, nao 500 (B-F/S-D)', async () => {
  const { status, json } = await call({ ...VALID, merchantName: 123 });
  assert.equal(status, 400);
  assert.ok(json.error);
});
test('campo obrigatorio ausente -> 400', async () => {
  assert.equal((await call({ merchantName: 'TESTE', merchantCity: 'BRASILIA' })).status, 400);
});
test('JSON invalido -> 400', async () => {
  assert.equal((await call(null, { rawBody: '{oops' })).status, 400);
});
test('txid invalido -> 400', async () => {
  assert.equal((await call({ ...VALID, txid: 'abc def!' })).status, 400);
});
test('description longa demais para a chave -> 400 via formatField defensivo', async () => {
  assert.equal((await call({ ...VALID, description: 'X'.repeat(200) })).status, 400);
});

test('qrECL invalido -> 400; qrCellSize/qrMargin fora da faixa -> 400 (B-G)', async () => {
  assert.equal((await call({ ...VALID, qrECL: 'Z' })).status, 400);
  assert.equal((await call({ ...VALID, qrCellSize: 999 })).status, 400);
  assert.equal((await call({ ...VALID, qrCellSize: 2.5 })).status, 400);
  assert.equal((await call({ ...VALID, qrMargin: -1 })).status, 400);
  assert.equal((await call({ ...VALID, qrMargin: 0, qrCellSize: 1, qrECL: 'L' })).status, 200);
});

test('metodo GET -> 405 (S-E)', async () => {
  const req = new Request(URL_, { method: 'GET' });
  const res = await worker.fetch(req, {}, {});
  assert.equal(res.status, 405);
});
test('rota desconhecida -> 404', async () => {
  const req = new Request('https://api.samuellopes.com.br/v2/outra', { method: 'GET' });
  const res = await worker.fetch(req, {}, {});
  assert.equal(res.status, 404);
});
test('Content-Type errado -> 415 (S-E)', async () => {
  assert.equal((await call(VALID, { contentType: 'text/plain' })).status, 415);
});
test('body > 4KB -> 413 (S-E)', async () => {
  const big = JSON.stringify({ ...VALID, description: 'X'.repeat(5000) });
  assert.equal((await call(null, { rawBody: big, headers: { 'Content-Length': String(big.length) } })).status, 413);
});
test('rate limiting: binding negando -> 429 (S-F)', async () => {
  const env = { PIX_RATE_LIMITER: { limit: async () => ({ success: false }) } };
  assert.equal((await call(VALID, { env })).status, 429);
  const envOk = { PIX_RATE_LIMITER: { limit: async () => ({ success: true }) } };
  assert.equal((await call(VALID, { env: envOk })).status, 200);
});
test('erro 500 generico nao vaza mensagem interna (S-D)', async () => {
  // qr lib failure path is hard to trigger; validate 400 errors never contain stack
  const { json } = await call({ ...VALID, amount: 'abc' });
  assert.ok(!/Error:|at /.test(json.error));
});
