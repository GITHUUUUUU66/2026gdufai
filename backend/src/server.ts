import { buildApp } from './app.ts';
import { loadConfig } from './config/index.ts';
import { openDatabase } from './db/client.ts';
import { seedCategories } from './db/seed/categories.ts';
import { seedDemoUser } from './db/seed/users.ts';
import { countAuthAccounts, seedAdminAccount } from './modules/auth/index.ts';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { registerFrontend } from './frontend.ts';

const config = loadConfig();
const db = openDatabase(config.databasePath);
seedCategories(db);
seedDemoUser(db, config.demoUserId);
await seedAdminAccount(db, config);

const app = buildApp({ config, db });
if (config.authRequired === true && countAuthAccounts(db) === 0) {
  if (config.authAllowRegister === false) {
    db.close();
    throw new Error(
      '未检测到任何登录账号且已关闭自助注册：请配置 AUTH_ADMIN_USERNAME + AUTH_ADMIN_PASSWORD_HASH 预置管理员，或在受控环境临时设置 AUTH_ALLOW_REGISTER=true 完成首次注册。'
    );
  }
  app.log.warn(
    '当前无任何账号且开放注册，首个注册账号将成为 admin；初始化完成后请关闭 AUTH_ALLOW_REGISTER。'
  );
}
if (config.nodeEnv === 'production' && config.authAllowRegister !== false) {
  app.log.warn(
    '生产环境当前开放自助注册（AUTH_ALLOW_REGISTER 未显式设为 false）；若同时未预置管理员，首个注册账号将成为 admin，请尽快完成初始化并关闭自助注册。'
  );
}
const frontendRoot = fileURLToPath(new URL('../../frontend/dist/', import.meta.url));
if (existsSync(`${frontendRoot}/index.html`)) {
  await registerFrontend(app, frontendRoot);
} else if (config.nodeEnv === 'production') {
  throw new Error('生产启动前必须先构建 frontend/dist');
}

async function shutdown(signal: string): Promise<void> {
  app.log.info(`收到 ${signal}，正在关闭服务`);
  await app.close();
  db.close();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ port: config.port, host: '0.0.0.0' });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
