import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { openDatabase } from '../../src/db/client.ts';
import { seedDemoUser } from '../../src/db/seed/users.ts';
import { saveCaptureUpload } from '../../src/modules/capture/index.ts';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n+QAAAAASUVORK5CYII=', 'base64');
const token = 'fake-receipt-token';
const date = '2026-11-29';
const time = date + 'T12:00:00+08:00';
const db = openDatabase(':memory:');
const uploadDir = await mkdtemp(join(tmpdir(), 'gdufai-receipt-'));
const app = buildApp({ config: { port: 0, nodeEnv: 'test', databasePath: ':memory:', uploadDir, authToken: token, demoUserId: 'u_001' }, db });

function insert(id: string, userId: string, modality: string, sourceRef: string | null, status = 'confirmed') {
  db.prepare(`INSERT INTO transactions
    (id, user_id, direction, direction_source, amount_cents, merchant, occurred_at, occurred_date, time_source,
      status, source_modality, source_ref, idempotency_key, created_at, updated_at)
    VALUES (?, ?, 'expense', 'explicit', 2250, '虚构商户', ?, ?, 'explicit', ?, ?, ?, ?, ?, ?)`)
    .run(id, userId, time, date, status, modality, sourceRef, id, time, time);
}

function get(id: string, authorization?: string | null) {
  const tokenToUse = authorization === undefined ? token : authorization;
  return app.inject({ method: 'GET', url: '/api/transactions/' + id + '/receipt',
    headers: tokenToUse === null ? {} : { authorization: 'Bearer ' + tokenToUse } });
}

beforeAll(async () => {
  seedDemoUser(db, 'u_001');
  seedDemoUser(db, 'u_other');
  const saved = await saveCaptureUpload({ uploadDir, mimeType: 'image/png', bytes: png });
  if (!saved.ok) throw new Error(saved.failure.message);
  const ref = saved.upload.sourceRef;
  insert('tx_image', 'u_001', 'image', ref);
  insert('tx_other', 'u_other', 'image', ref);
  insert('tx_void', 'u_001', 'image', ref, 'void');
  insert('tx_audio', 'u_001', 'voice', ref);
  insert('tx_text', 'u_001', 'text', null);
  insert('tx_missing_ref', 'u_001', 'image', null);
  insert('tx_invalid_ref', 'u_001', 'image', '../sample.png');
  insert('tx_missing_file', 'u_001', 'image', 'uploads/2026/11/00000000-0000-4000-a000-000000000001.png');
});

afterAll(async () => {
  await app.close();
  db.close();
  await rm(uploadDir, { recursive: true, force: true });
});

describe('只读小票原图', () => {
  it('返回原始图片和私有响应头，保持账单不变', async () => {
    const before = db.prepare('SELECT count(*) AS count FROM transactions').get();
    const response = await get('tx_image');
    expect(response.statusCode).toBe(200);
    expect(response.rawPayload).toEqual(png);
    expect(response.headers).toMatchObject({
      'content-type': 'image/png',
      'cache-control': 'private, no-store',
      'content-disposition': 'inline',
      'x-content-type-options': 'nosniff',
    });
    expect(db.prepare('SELECT count(*) AS count FROM transactions').get()).toEqual(before);
  });

  it.each([null, 'wrong-token'])('对账单查找前拦截无效凭据 %s', async (authorization) => {
    for (const id of ['tx_image', 'tx_unknown']) {
      const response = await get(id, authorization);
      expect(response.statusCode).toBe(401);
      expect(response.json().error.code).toBe('UNAUTHORIZED');
    }
  });

  it.each(['tx_unknown', 'tx_other', 'tx_void'])('%s 不暴露账单归属或状态', async (id) => {
    const response = await get(id);
    expect(response.statusCode).toBe(404);
    expect(response.json().error).toMatchObject({ code: 'TRANSACTION_NOT_FOUND', field: 'id' });
  });

  it.each(['tx_text', 'tx_audio', 'tx_missing_ref', 'tx_invalid_ref', 'tx_missing_file'])('%s 使用同一不可用响应', async (id) => {
    const response = await get(id);
    expect(response.statusCode).toBe(404);
    expect(response.json().error).toEqual({ code: 'RECEIPT_NOT_FOUND', message: '原始小票不可用', field: 'receipt' });
  });
});
