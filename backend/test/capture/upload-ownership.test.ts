import Database from 'better-sqlite3';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import type { AppConfig } from '../../src/config/index.ts';
import { openDatabase } from '../../src/db/client.ts';
import { seedCategories } from '../../src/db/seed/categories.ts';
import { seedDemoUser } from '../../src/db/seed/users.ts';
import { createAuthRateLimiter } from '../../src/modules/auth/index.ts';
import {
  createCaptureExtractor,
  findCaptureUploadOwner,
  saveCaptureUpload,
  type CaptureAiProvider
} from '../../src/modules/capture/index.ts';

const SENT_AT = '2026-12-05T11:30:00+08:00';
const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n+QAAAAASUVORK5CYII=',
  'base64'
);
const WAV_BYTES = Buffer.from(
  'UklGRkQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YSAAAAAA',
  'base64'
);

const migrationsDir = fileURLToPath(new URL('../../src/db/migrations/', import.meta.url));
const latestMigrationVersion = Math.max(
  ...readdirSync(migrationsDir)
    .filter((file) => file.endsWith('.sql'))
    .map((file) => Number(file.slice(0, 3)))
);

function extractCookie(setCookieHeader: string | string[] | undefined): string {
  const first = Array.isArray(setCookieHeader) ? setCookieHeader[0] : setCookieHeader;
  if (!first) {
    throw new Error('缺少 Set-Cookie 响应头');
  }
  return first.split(';')[0]!;
}

function buildMultipart(boundary: string, filename: string, contentType: string, bytes: Uint8Array) {
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    payload: Buffer.concat([head, Buffer.from(bytes), tail])
  };
}

describe('M1/M2 sourceRef 多用户归属隔离（#112 P0-1）', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!;
      await fn();
    }
  });

  async function setup() {
    const uploadDir = await mkdtemp(join(tmpdir(), 'gdufai-upload-owner-'));
    const db = openDatabase(':memory:');
    seedCategories(db);
    const config: AppConfig = {
      port: 0,
      nodeEnv: 'test',
      databasePath: ':memory:',
      uploadDir,
      authToken: null,
      demoUserId: 'u_001',
      authRequired: true,
      authAllowRegister: true,
      authSessionTtlSec: 3600,
      authCookieSecure: false
    };
    seedDemoUser(db, config.demoUserId);

    let aiCalls = 0;
    const provider: CaptureAiProvider = {
      async completeJson() {
        aiCalls += 1;
        return JSON.stringify({ patch: { amount: 28.5 } });
      },
      async completeVisionJson() {
        aiCalls += 1;
        return JSON.stringify({
          readable: true,
          ocrText: '便利店 28.50',
          records: [
            {
              amount: 28.5,
              merchant: '星河便利店',
              occurredAt: SENT_AT,
              direction: 'expense',
              confidence: 0.95,
              rawText: '星河便利店小票 28.50元'
            }
          ]
        });
      },
      async transcribeAudio() {
        aiCalls += 1;
        return '公交车两元';
      }
    };

    const app = buildApp({
      config,
      db,
      rateLimiter: createAuthRateLimiter({ maxAttempts: 10, windowMs: 60_000, lockMs: 60_000 }),
      captureExtractor: createCaptureExtractor({ uploadDir, provider })
    });

    cleanups.push(async () => {
      await app.close();
      db.close();
      await rm(uploadDir, { recursive: true, force: true });
    });

    const regA = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'alice_own', password: 'Password123!' }
    });
    const regB = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'bob_own', password: 'Password123!' }
    });
    expect(regA.statusCode).toBe(201);
    expect(regB.statusCode).toBe(201);

    return {
      db,
      app,
      uploadDir,
      getAiCalls: () => aiCalls,
      userA: { id: (regA.json() as { user: { id: string } }).user.id, cookie: extractCookie(regA.headers['set-cookie']) },
      userB: { id: (regB.json() as { user: { id: string } }).user.id, cookie: extractCookie(regB.headers['set-cookie']) }
    };
  }

  it('禁止跨用户抽取、追问、挂账导入及小票读取，允许上传本人全链路访问', async () => {
    const { db, app, getAiCalls, userA, userB } = await setup();

    const imgForm = buildMultipart('b-img', 'receipt.png', 'image/png', PNG_BYTES);
    const upImg = await app.inject({
      method: 'POST',
      url: '/api/capture/uploads',
      headers: { cookie: userA.cookie, 'content-type': imgForm.contentType },
      payload: imgForm.payload
    });
    expect(upImg.statusCode).toBe(201);
    const imgRef = (upImg.json() as { sourceRef: string }).sourceRef;

    const voiceForm = buildMultipart('b-voice', 'memo.wav', 'audio/wav', WAV_BYTES);
    const upVoice = await app.inject({
      method: 'POST',
      url: '/api/capture/uploads',
      headers: { cookie: userA.cookie, 'content-type': voiceForm.contentType },
      payload: voiceForm.payload
    });
    expect(upVoice.statusCode).toBe(201);
    const voiceRef = (upVoice.json() as { sourceRef: string }).sourceRef;

    expect(findCaptureUploadOwner(db, imgRef)).toBe(userA.id);
    expect(findCaptureUploadOwner(db, voiceRef)).toBe(userA.id);

    // 用户 B 盗用 A 的图片 / 语音 sourceRef 调 draft 抽取，必须在调用 AI 前被拦截
    const aiBefore = getAiCalls();
    const bExtractImg = await app.inject({
      method: 'POST',
      url: '/api/capture/extract',
      headers: { cookie: userB.cookie },
      payload: { mode: 'draft', modality: 'image', sourceRef: imgRef, sentAt: SENT_AT }
    });
    expect(bExtractImg.statusCode).toBe(422);
    expect(bExtractImg.json()).toMatchObject({ error: { code: 'INVALID_CAPTURE_INPUT', field: 'sourceRef' } });

    const bExtractVoice = await app.inject({
      method: 'POST',
      url: '/api/capture/extract',
      headers: { cookie: userB.cookie },
      payload: { mode: 'draft', modality: 'voice', sourceRef: voiceRef, sentAt: SENT_AT }
    });
    expect(bExtractVoice.statusCode).toBe(422);
    expect(bExtractVoice.json()).toMatchObject({ error: { code: 'INVALID_CAPTURE_INPUT', field: 'sourceRef' } });

    // 用户 B 盗用 A 的 sourceRef 调 followup 追问，必须在调用 AI 前被拦截
    const bFollowup = await app.inject({
      method: 'POST',
      url: '/api/capture/extract',
      headers: { cookie: userB.cookie },
      payload: {
        mode: 'followup',
        currentDraft: {
          amount: null,
          merchant: '星河便利店',
          occurredAt: SENT_AT,
          direction: 'expense',
          confidence: 0.9,
          rawText: '星河便利店小票',
          modality: 'image',
          sourceRef: imgRef
        },
        followupText: '28块5',
        sentAt: SENT_AT
      }
    });
    expect(bFollowup.statusCode).toBe(422);
    expect(bFollowup.json()).toMatchObject({
      error: { code: 'INVALID_CAPTURE_INPUT', field: 'currentDraft.sourceRef' }
    });
    expect(getAiCalls()).toBe(aiBefore);

    // 用户 B 试图将 A 的 sourceRef 或未登记的受控 UUID 路径挂到自己的账单上
    for (const badRef of [imgRef, 'uploads/2026/12/550e8400-e286-41d4-a716-446655440099.png']) {
      const bImport = await app.inject({
        method: 'POST',
        url: '/api/transactions/import',
        headers: { cookie: userB.cookie },
        payload: {
          version: 1,
          batchId: 'b_steal',
          sentAt: SENT_AT,
          records: [
            {
              recordId: 'r_steal',
              userId: userB.id,
              amount: 28.5,
              merchant: '冒名商户',
              occurredAt: SENT_AT,
              direction: 'expense',
              confidence: 0.9,
              rawText: '冒名挂账',
              modality: 'image',
              sourceRef: badRef,
              chatAt: SENT_AT,
              idempotencyKey: 'k_steal_' + badRef
            }
          ]
        }
      });
      expect(bImport.statusCode).toBe(400);
      expect(bImport.json()).toMatchObject({
        error: { code: 'INVALID_BATCH', field: 'records[0].sourceRef' }
      });
    }

    // 纵深防御：即使脏库写入了 userB 挂 userA sourceRef 的账单，/receipt 也不允许返回他人文件
    db.prepare(
      `INSERT INTO transactions
        (id, user_id, direction, direction_source, amount_cents, merchant, occurred_at, occurred_date, time_source,
         status, source_modality, source_ref, idempotency_key, created_at, updated_at)
       VALUES ('tx_dirty_cross', ?, 'expense', 'explicit', 2850, '脏账单', ?, '2026-12-05', 'explicit',
               'confirmed', 'image', ?, 'k_dirty_cross', ?, ?)`
    ).run(userB.id, SENT_AT, imgRef, SENT_AT, SENT_AT);

    const bReceipt = await app.inject({
      method: 'GET',
      url: '/api/transactions/tx_dirty_cross/receipt',
      headers: { cookie: userB.cookie }
    });
    expect(bReceipt.statusCode).toBe(404);
    expect(bReceipt.json()).toMatchObject({
      error: { code: 'RECEIPT_NOT_FOUND', field: 'receipt' }
    });

    // 用户 A 自己完整走通：draft -> followup -> import -> /receipt 全部成功
    const aDraft = await app.inject({
      method: 'POST',
      url: '/api/capture/extract',
      headers: { cookie: userA.cookie },
      payload: { mode: 'draft', modality: 'image', sourceRef: imgRef, sentAt: SENT_AT }
    });
    expect(aDraft.statusCode).toBe(200);
    const firstDraft = (aDraft.json() as { drafts: Array<Record<string, unknown>> }).drafts[0]!;

    const aFollowup = await app.inject({
      method: 'POST',
      url: '/api/capture/extract',
      headers: { cookie: userA.cookie },
      payload: { mode: 'followup', currentDraft: firstDraft, followupText: '实付28.5元', sentAt: SENT_AT }
    });
    expect(aFollowup.statusCode).toBe(200);

    const aImport = await app.inject({
      method: 'POST',
      url: '/api/transactions/import',
      headers: { cookie: userA.cookie },
      payload: {
        version: 1,
        batchId: 'b_a_ok',
        sentAt: SENT_AT,
        records: [
          {
            ...firstDraft,
            recordId: 'r_a_ok',
            userId: userA.id,
            chatAt: SENT_AT,
            idempotencyKey: 'k_a_ok'
          }
        ]
      }
    });
    expect(aImport.statusCode).toBe(201);
    const txId = (aImport.json() as { results: Array<{ transactionId: string }> }).results[0]!.transactionId;

    const aReceipt = await app.inject({
      method: 'GET',
      url: `/api/transactions/${txId}/receipt`,
      headers: { cookie: userA.cookie }
    });
    expect(aReceipt.statusCode).toBe(200);
    expect(aReceipt.rawPayload).toEqual(PNG_BYTES);
  });

  it('v4 旧库升级后自动回填历史账单 sourceRef 归属，防止他人抢占或读取', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gdufai-v4-v5-'));
    const dbPath = join(dir, 'legacy-v4.db');
    const uploadDir = join(dir, 'uploads');

    const raw = new Database(dbPath);
    for (const file of ['001_init.sql', '002_refund_neutral.sql', '003_loan_interest.sql', '004_multi_user_auth.sql']) {
      raw.exec(readFileSync(join(migrationsDir, file), 'utf8'));
    }
    raw.pragma('user_version = 4');

    const saved = await saveCaptureUpload({
      uploadDir,
      bytes: PNG_BYTES,
      mimeType: 'image/png',
      now: new Date(SENT_AT)
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;

    raw
      .prepare("INSERT INTO users (id, nickname, created_at) VALUES ('u_001', 'u_001', ?)")
      .run(SENT_AT);
    raw
      .prepare(
        `INSERT INTO transactions
          (id, user_id, direction, direction_source, amount_cents, merchant, occurred_at, occurred_date, time_source,
           status, source_modality, source_ref, idempotency_key, created_at, updated_at)
         VALUES ('tx_hist_img', 'u_001', 'expense', 'explicit', 1500, '历史小票商户', ?, '2026-12-05', 'explicit',
                 'confirmed', 'image', ?, 'u_001::k_hist', ?, ?)`
      )
      .run(SENT_AT, saved.upload.sourceRef, SENT_AT, SENT_AT);
    raw.close();

    const db = openDatabase(dbPath);
    seedCategories(db);
    const app = buildApp({
      config: {
        port: 0,
        nodeEnv: 'test',
        databasePath: dbPath,
        uploadDir,
        authToken: null,
        demoUserId: 'u_001',
        authRequired: true,
        authAllowRegister: true,
        authSessionTtlSec: 3600,
        authCookieSecure: false
      },
      db,
      rateLimiter: createAuthRateLimiter({ maxAttempts: 10, windowMs: 60_000, lockMs: 60_000 })
    });

    cleanups.push(async () => {
      await app.close();
      db.close();
      rmSync(dir, { recursive: true, force: true });
    });

    expect(Number(db.pragma('user_version', { simple: true }))).toBe(latestMigrationVersion);
    expect(findCaptureUploadOwner(db, saved.upload.sourceRef)).toBe('u_001');

    // 其他新注册用户无法盗用历史 u_001 的受控 sourceRef
    const regAttacker = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { username: 'attacker_hist', password: 'Password123!' }
    });
    expect(regAttacker.statusCode).toBe(201);
    const attackerId = (regAttacker.json() as { user: { id: string } }).user.id;
    const attackerCookie = extractCookie(regAttacker.headers['set-cookie']);

    const hijackImport = await app.inject({
      method: 'POST',
      url: '/api/transactions/import',
      headers: { cookie: attackerCookie },
      payload: {
        version: 1,
        batchId: 'b_hist_steal',
        sentAt: SENT_AT,
        records: [
          {
            recordId: 'r_hist_steal',
            userId: attackerId,
            amount: 15,
            merchant: '偷历史小票',
            occurredAt: SENT_AT,
            direction: 'expense',
            confidence: 0.9,
            rawText: '偷历史小票',
            modality: 'image',
            sourceRef: saved.upload.sourceRef,
            chatAt: SENT_AT,
            idempotencyKey: 'k_hist_steal'
          }
        ]
      }
    });
    expect(hijackImport.statusCode).toBe(400);
    expect(hijackImport.json()).toMatchObject({
      error: { code: 'INVALID_BATCH', field: 'records[0].sourceRef' }
    });

    // 原主 u_001 仍可通过 Bearer 路径正常读取历史小票（配置有 token 时测试或绑定账户）
    // 这里直接校验 db 归属与无认证冲突时 u_001 在 open 模式或后续登录后均可读取
    const row = db
      .prepare('SELECT user_id, modality, mime_type FROM capture_uploads WHERE source_ref = ?')
      .get(saved.upload.sourceRef) as { user_id: string; modality: string; mime_type: string };
    expect(row).toEqual({ user_id: 'u_001', modality: 'image', mime_type: 'image/png' });
  });
});
