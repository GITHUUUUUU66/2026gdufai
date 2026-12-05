import { createHash, randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

export const SESSION_COOKIE_NAME = 'qimiao_session';

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEY_LEN = 64;

/** 异步 scrypt，避免同步派生阻塞 Fastify 事件循环。 */
function scryptAsync(password: string, salt: string, keylen: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keylen, options, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey);
    });
  });
}

/** 使用 Node 原生 scrypt 生成加盐密码哈希（格式：scrypt$N$r$p$saltHex$hashHex）。 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derived = (
    await scryptAsync(password, salt, SCRYPT_KEY_LEN, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P
    })
  ).toString('hex');
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived}`;
}

/** 校验存储密码哈希字符串格式是否合法。 */
export function isValidPasswordHash(storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false;
  }
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4] ?? '';
  const hashHex = parts[5] ?? '';
  if (
    !Number.isInteger(n) ||
    n < 1024 ||
    n > 131072 ||
    !Number.isInteger(r) ||
    r <= 0 ||
    r > 64 ||
    !Number.isInteger(p) ||
    p <= 0 ||
    p > 16
  ) {
    return false;
  }
  return /^[0-9a-f]{16,}$/i.test(salt) && /^[0-9a-f]{32,}$/i.test(hashHex) && hashHex.length % 2 === 0;
}

/** 恒定时间比对明文密码与 scrypt 哈希。 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (!isValidPasswordHash(storedHash)) {
    return false;
  }
  const [, nText, rText, pText, salt, expectedHex] = storedHash.split('$');
  const expected = Buffer.from(expectedHex!, 'hex');
  const actual = await scryptAsync(password, salt!, expected.length, {
    N: Number(nText),
    r: Number(rText),
    p: Number(pText)
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

let dummyPasswordHash: Promise<string> | null = null;

/** 用户不存在时用于均衡耗时的哑哈希；懒加载，避免模块初始化期同步阻塞。 */
export function getDummyPasswordHash(): Promise<string> {
  dummyPasswordHash ??= hashPassword('qimiao-dummy-timing-guard');
  return dummyPasswordHash;
}

/** 生成 256-bit URL 安全随机会话令牌。 */
export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

/** 计算会话令牌的 SHA-256 摘要（只把摘要落库）。 */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** 恒定时间比较两个 UTF-8 字符串（供 Bearer Token 比对使用）。 */
export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/** 解析 HTTP Cookie 请求头为键值对。 */
export function parseCookies(cookieHeader: string | string[] | undefined): Record<string, string> {
  const raw = Array.isArray(cookieHeader) ? cookieHeader.join('; ') : cookieHeader;
  if (!raw) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const name = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    if (!name) {
      continue;
    }
    try {
      result[name] = decodeURIComponent(val);
    } catch {
      result[name] = val;
    }
  }
  return result;
}

/** 序列化 HttpOnly 会话 Set-Cookie 字符串。 */
export function serializeSessionCookie(
  token: string,
  options: { readonly maxAgeSec: number; readonly secure: boolean }
): string {
  const maxAge = Math.max(0, Math.floor(options.maxAgeSec));
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${options.secure ? '; Secure' : ''}`;
}

/** 生成立即清除会话 Cookie 的 Set-Cookie 字符串。 */
export function clearSessionCookie(secure: boolean): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;
}
