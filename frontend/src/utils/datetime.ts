const OFFSET_MS = 8 * 60 * 60 * 1000;

function pad2(num: number): string {
  return num < 10 ? `0${num}` : String(num);
}

function formatUtcMsAsPlus8(utcMs: number): string {
  const d = new Date(utcMs + OFFSET_MS);
  const y = d.getUTCFullYear();
  const m = pad2(d.getUTCMonth() + 1);
  const day = pad2(d.getUTCDate());
  const h = pad2(d.getUTCHours());
  const min = pad2(d.getUTCMinutes());
  const s = pad2(d.getUTCSeconds());
  return `${y}-${m}-${day}T${h}:${min}:${s}+08:00`;
}

/**
 * 将时间字符串标准化为带 +08:00 偏移的 ISO-8601 字符串，缺失返回 null。
 * @param raw 原始时间字符串
 */
export function normalizeIsoOffset(raw: string | null | undefined): string | null {
  if (!raw || raw.trim() === '') {
    return null;
  }
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    const withSec = trimmed.length === 16 ? `${trimmed}:00` : trimmed;
    return `${withSec}+08:00`;
  }
  if (trimmed.endsWith('+08:00')) {
    return trimmed;
  }
  const parsed = Date.parse(trimmed);
  if (Number.isNaN(parsed)) {
    return null;
  }
  return formatUtcMsAsPlus8(parsed);
}

/** 获取运行期主设备本地时刻对应的东八区日历日期与时间各分量。 */
export function deviceDateParts(date: Date = new Date()) {
  const d = new Date(date.getTime() + OFFSET_MS);
  return {
    year: String(d.getUTCFullYear()),
    month: pad2(d.getUTCMonth() + 1),
    day: pad2(d.getUTCDate()),
    hour: pad2(d.getUTCHours()),
    minute: pad2(d.getUTCMinutes()),
    second: pad2(d.getUTCSeconds()),
  };
}

/** 返回主设备当前时刻对应的东八区日期键（YYYY-MM-DD）。 */
export function deviceDateKey(date: Date = new Date()): string {
  const p = deviceDateParts(date);
  return `${p.year}-${p.month}-${p.day}`;
}

/** 返回主设备当前时刻对应的东八区 datetime-local 值（YYYY-MM-DDTHH:mm 或含秒）。 */
export function deviceDateTimeLocal(date: Date = new Date(), withSeconds = false): string {
  const p = deviceDateParts(date);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}${withSeconds ? `:${p.second}` : ''}`;
}

/** 返回主设备当前时刻的东八区时间（ISO-8601 +08:00），用于默认发生时间与入库兜底。 */
export function deviceNowIso(date: Date = new Date()): string {
  return formatUtcMsAsPlus8(date.getTime());
}

/** 订阅窗口激活/页面切回与周期时钟事件，跨日、唤醒或停留后自动同步设备时间。 */
export function subscribeDeviceDateRefresh(onRefresh: () => void, intervalMs = 30_000): () => void {
  const onVisible = () => {
    if (typeof document === 'undefined' || document.visibilityState !== 'hidden') onRefresh();
  };
  let timerId: ReturnType<typeof setInterval> | null = null;
  if (typeof window !== 'undefined') {
    if (typeof window.addEventListener === 'function') {
      window.addEventListener('focus', onRefresh);
      window.addEventListener('pageshow', onRefresh);
    }
    if (intervalMs > 0) timerId = setInterval(onRefresh, intervalMs);
  }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', onVisible);
  }
  return () => {
    if (timerId !== null) clearInterval(timerId);
    if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
      window.removeEventListener('focus', onRefresh);
      window.removeEventListener('pageshow', onRefresh);
    }
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
      document.removeEventListener('visibilitychange', onVisible);
    }
  };
}

/** 表单统一校验真实日历日期与时间；支持 YYYY-MM-DD（默认 12:00:00）与完整 ISO 时间，空字段保留 null。 */
export function parseDateTime(input: string | null | undefined): { value: string | null; error: string | null } {
  const raw = input?.trim() ?? '';
  if (!raw) return { value: null, error: null };
  const invalid = { value: null, error: '请核对发生时间，未知时留空。' };
  const normalizedInput = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T12:00:00` : raw;
  const match = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?$/.exec(normalizedInput);
  if (!match) return invalid;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (month < 1 || month > 12 || day < 1 || day > (days[month - 1] ?? 0)) return invalid;
  const value = normalizeIsoOffset(normalizedInput);
  return value === null || Number.isNaN(Date.parse(value)) ? invalid : { value, error: null };
}

/**
 * 返回当前东八区时间（ISO-8601 +08:00），不产生 Z 结尾。
 */
export function nowIso(): string {
  return formatUtcMsAsPlus8(Date.now());
}

/**
 * 提取东八区 YYYY-MM-DD 日期键，缺失返回空串。
 * @param iso 时间字符串
 */
export function toDateKey(iso: string | null | undefined): string {
  const normalized = normalizeIsoOffset(iso);
  return normalized ? normalized.slice(0, 10) : '';
}

/**
 * 提取东八区 YYYY-MM 月份键，缺失返回空串。
 * @param iso 时间字符串
 */
export function toMonthKey(iso: string | null | undefined): string {
  const normalized = normalizeIsoOffset(iso);
  return normalized ? normalized.slice(0, 7) : '';
}

/**
 * 格式化展示用日期时间（YYYY-MM-DD HH:mm），缺失返回破折号。
 * @param iso 时间字符串
 */
export function fmtDateTime(iso: string | null | undefined): string {
  const normalized = normalizeIsoOffset(iso);
  if (!normalized) {
    return '—';
  }
  return `${normalized.slice(0, 10)} ${normalized.slice(11, 16)}`;
}

/**
 * 格式化展示用日期（YYYY-MM-DD），缺失返回破折号。
 * @param iso 时间字符串
 */
export function fmtDate(iso: string | null | undefined): string {
  const normalized = normalizeIsoOffset(iso);
  return normalized ? normalized.slice(0, 10) : '—';
}

/**
 * 转换为原生 datetime-local 输入框所需值（YYYY-MM-DDTHH:mm）。
 * @param iso 时间字符串
 */
export function toDatetimeLocal(iso: string | null | undefined): string {
  const normalized = normalizeIsoOffset(iso);
  return normalized ? normalized.slice(0, 16) : '';
}

/**
 * 生成以基准日为终点的连续 7 天升序日期键（YYYY-MM-DD）。
 * @param anchorDateKey 基准日期键（YYYY-MM-DD）
 */
export function recent7Keys(anchorDateKey: string): string[] {
  const parts = anchorDateKey.split('-');
  const y = Number(parts[0] ?? 2026);
  const m = Number(parts[1] ?? 11) - 1;
  const d = Number(parts[2] ?? 16);
  const anchorMs = Date.UTC(y, m, d);
  const keys: string[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const dt = new Date(anchorMs - offset * 86_400_000);
    keys.push(`${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`);
  }
  return keys;
}
