/**
 * 生成 UUID v4。
 *
 * `crypto.randomUUID` 仅在安全上下文（HTTPS 或受信任的 localhost）可用；
 * 局域网 IP + HTTP 访问或旧浏览器下会缺失。这里优先用原生实现，其次用
 * `crypto.getRandomValues` 生成符合 RFC 4122 的 v4 UUID，最后才退回
 * `Math.random`，避免应用在挂载阶段直接白屏。
 */
export function createUuid(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    try {
      return cryptoApi.randomUUID();
    } catch {
      // 某些环境存在该函数但调用受限，继续走降级实现。
    }
  }

  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = Math.floor(Math.random() * 16);
    const value = char === 'x' ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}
