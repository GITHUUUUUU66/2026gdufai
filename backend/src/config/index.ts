import { resolve } from 'node:path';
import { loadSmtpConfig, type SmtpConfig } from './smtp.ts';
import {
  loadAiConfig,
  type AiConfig,
  type AiEndpointConfig,
  type AsrEndpointConfig,
  type AsrProtocol,
  type OcrEndpointConfig,
  type OcrProtocol
} from './ai.ts';
import { loadAuditConfig, type AuditConfig } from './audit.ts';

export {
  loadAiConfig,
  loadAuditConfig,
  type AiConfig,
  type AiEndpointConfig,
  type AsrEndpointConfig,
  type AsrProtocol,
  type AuditConfig,
  type OcrEndpointConfig,
  type OcrProtocol
};

/** 应用配置。业务代码只从这里取配置，不直接读 process.env。 */
export interface AppConfig {
  readonly port: number;
  readonly nodeEnv: string;
  readonly databasePath: string;
  readonly uploadDir: string;
  readonly authToken: string | null;
  /** 单用户演示的唯一用户；入站 userId 必须与之一致，读接口不接受 userId。 */
  readonly demoUserId: string;
  /** 是否开启全站鉴权（默认非 test 环境开启）。 */
  readonly authRequired?: boolean;
  /** 是否允许自助注册新用户（默认 true）。 */
  readonly authAllowRegister?: boolean;
  /** 会话有效期（秒，默认 7 天）。 */
  readonly authSessionTtlSec?: number;
  /** Cookie 是否强制附加 Secure（HTTPS/反代会自动附加）。 */
  readonly authCookieSecure?: boolean;
  /** 是否信任反向代理的 X-Forwarded-* 头（默认 false）。 */
  readonly trustProxy?: boolean;
  /** 可选启动期预设管理员用户名。 */
  readonly authAdminUsername?: string | null;
  /** 可选启动期预设管理员明文密码（仅未配置 hash 时使用）。 */
  readonly authAdminPassword?: string | null;
  /** 可选启动期预设管理员 scrypt 哈希。 */
  readonly authAdminPasswordHash?: string | null;
  /** 外部 AI 服务端点配置；测试构造最小 AppConfig 时可省略。 */
  readonly ai?: AiConfig;
  readonly smtp?: SmtpConfig;
  /** 部分设置 SMTP 时，仅记录缺少的环境变量名称。 */
  readonly smtpMissingFields?: readonly string[];
  /** 月度收支异常审计阈值；测试构造最小 AppConfig 时可省略（路由回退默认值）。 */
  readonly audit?: AuditConfig;
}

function readOptionalTrimmed(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function readPositiveInt(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined || value.trim() === '') {
    return fallback;
  }
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`环境变量 ${name} 必须是正整数，当前值: ${value}`);
  }
  return parsed;
}

/**
 * 读取并校验环境变量。
 * `.env` 由启动脚本的 `--env-file-if-exists` 注入，这里只负责校验与默认值。
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const authToken = env.APP_AUTH_TOKEN;
  const demoUserId = env.DEMO_USER_ID?.trim();
  const nodeEnv = env.NODE_ENV ?? 'development';
  const authRequired =
    env.AUTH_REQUIRED === 'true'
      ? true
      : env.AUTH_REQUIRED === 'false'
        ? false
        : nodeEnv !== 'test';
  const trustProxy = env.TRUST_PROXY === 'true';
  const authAllowRegister =
    env.AUTH_ALLOW_REGISTER === 'true'
      ? true
      : env.AUTH_ALLOW_REGISTER === 'false'
        ? false
        : nodeEnv !== 'production';
  return {
    port: readPositiveInt(env.PORT, 3000, 'PORT'),
    nodeEnv,
    databasePath: resolve(env.DATABASE_PATH ?? './data/app.db'),
    uploadDir: resolve(env.UPLOAD_DIR ?? './uploads'),
    authToken: authToken && authToken !== 'change-me' ? authToken : null,
    demoUserId: demoUserId !== undefined && demoUserId !== '' ? demoUserId : 'u_001',
    authRequired,
    authAllowRegister,
    authSessionTtlSec: readPositiveInt(env.AUTH_SESSION_TTL_SEC, 7 * 24 * 3600, 'AUTH_SESSION_TTL_SEC'),
    authCookieSecure: env.AUTH_COOKIE_SECURE === 'true',
    trustProxy,
    authAdminUsername: readOptionalTrimmed(env.AUTH_ADMIN_USERNAME),
    authAdminPassword: readOptionalTrimmed(env.AUTH_ADMIN_PASSWORD),
    authAdminPasswordHash: readOptionalTrimmed(env.AUTH_ADMIN_PASSWORD_HASH),
    ai: loadAiConfig(env),
    ...loadSmtpConfig(env),
    audit: loadAuditConfig(env)
  };
}
