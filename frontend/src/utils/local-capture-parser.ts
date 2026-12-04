import type { CaptureDraft } from '@gduf/capture-flow';
import { deviceDateKey, deviceNowIso, recent7Keys } from './datetime';

const QUERY_STOP_RE = /[？?]|多少|几笔|哪类|怎么|为何|为什么|预算|统计|分析|查一下|看看|帮我查/;
const INCOME_KW_RE = /工资|报销|兼职|收到|入账|奖金|收入|津贴|补贴|发薪|收款|转入/;
const EXPENSE_KW_RE = /花|买|吃|喝|打车|地铁|公交|外卖|点餐|付|交|租|充|早饭|早餐|午饭|午餐|晚饭|晚餐|夜宵|咖啡|奶茶|超市/;
const AMOUNT_RE = /(?:[¥￥]\s*|花了|用了|付了|消费|支出|收入|收到|入账|共)?(\d+(?:\.\d{1,2})?)\s*(?:元|块|人民币|RMB)?/i;
const EXPLICIT_AMOUNT_RE = /(?:[¥￥]\s*\d+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?\s*(?:元|块|人民币)|(?:花了|用了|付了|收到|入账|工资)\s*\d+(?:\.\d{1,2})?)/i;

function shiftDateKey(anchor: string, offsetDays: number): string {
  const [y, m, d] = anchor.split('-').map(Number);
  const ms = Date.UTC(y ?? 2026, (m ?? 11) - 1, d ?? 16) + offsetDays * 86_400_000;
  const dt = new Date(ms);
  const pad = (n: number) => (n < 10 ? `0${n}` : String(n));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

function parseRelativeTime(text: string, anchorDate: string): string | null {
  let dayOffset: number | null = null;
  if (text.includes('前天')) dayOffset = -2;
  else if (text.includes('昨天') || text.includes('昨晚')) dayOffset = -1;
  else if (text.includes('今天') || text.includes('今晚') || text.includes('刚')) dayOffset = 0;

  let timePart: string | null = null;
  if (/早上|早晨|早饭|早餐/.test(text)) timePart = '08:30:00';
  else if (/上午/.test(text)) timePart = '10:00:00';
  else if (/中午|午饭|午餐/.test(text)) timePart = '12:00:00';
  else if (/下午/.test(text)) timePart = '15:00:00';
  else if (/晚上|晚饭|晚餐|昨晚|今晚/.test(text)) timePart = '19:30:00';
  else if (/夜宵|凌晨/.test(text)) timePart = '22:00:00';

  if (dayOffset === null && timePart === null) {
    return anchorDate === deviceDateKey() ? deviceNowIso() : `${anchorDate}T12:00:00+08:00`;
  }
  const dateKey = shiftDateKey(anchorDate, dayOffset ?? 0);
  return `${dateKey}T${timePart ?? '12:00:00'}+08:00`;
}

/** 判断一句话是否更像自然语言记账陈述（而非查账提问）。 */
export function looksLikeCaptureIntent(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || QUERY_STOP_RE.test(trimmed)) return false;
  return EXPLICIT_AMOUNT_RE.test(trimmed);
}

/** 本地自然语言记账解析（用于 Mock 演示模式及离线兜底）。 */
export function parseLocalCaptureText(rawText: string, anchorDate = deviceDateKey()): CaptureDraft {
  const text = rawText.trim();
  const amountMatch = EXPLICIT_AMOUNT_RE.exec(text) ?? AMOUNT_RE.exec(text);
  let amount: number | null = null;
  if (amountMatch) {
    const numMatch = /\d+(?:\.\d{1,2})?/.exec(amountMatch[0]);
    const parsed = numMatch ? Number(numMatch[0]) : NaN;
    if (Number.isFinite(parsed) && parsed > 0) {
      amount = Math.round(parsed * 100) / 100;
    }
  }

  let direction: CaptureDraft['direction'] = null;
  if (INCOME_KW_RE.test(text)) direction = 'income';
  else if (EXPENSE_KW_RE.test(text) || amount !== null) direction = 'expense';

  const occurredAt = parseRelativeTime(text, anchorDate);

  let merchantText = text
    .replace(/前天|昨天|昨晚|今天|今晚|刚才|刚刚|早上|早晨|上午|中午|下午|晚上|夜宵|凌晨/g, '')
    .replace(/(?:花了|用了|付了|消费了|消费|买了|买|喝了|吃了|收到|入账|发了|了)\s*/g, '')
    .replace(/[¥￥]?\s*\d+(?:\.\d{1,2})?\s*(?:元|块|人民币)?/g, '')
    .replace(/[，。,.!！\s]+/g, ' ')
    .trim();
  if (!merchantText && /吃饭|早饭|早餐|午饭|午餐|晚饭|晚餐|夜宵/.test(text)) {
    merchantText = /早/.test(text) ? '早餐' : /午/.test(text) ? '午餐' : /晚/.test(text) ? '晚餐' : '餐饮消费';
  }
  const merchant = merchantText ? [...merchantText].slice(0, 24).join('') : null;

  return {
    amount,
    merchant,
    occurredAt,
    direction,
    confidence: amount !== null ? 0.85 : 0.45,
    rawText: text,
    modality: 'text',
    sourceRef: null,
  };
}

/** 为 Mock 模式的图片/音频附件生成可编辑待确认草稿。 */
export function createMockAttachmentDraft(file: File, caption = '', anchorDate = deviceDateKey()): CaptureDraft {
  const isAudio = file.type.startsWith('audio/') || /\.(wav|mp3|m4a|webm|ogg)$/i.test(file.name);
  const modality: CaptureDraft['modality'] = isAudio ? 'voice' : 'image';
  const note = caption.trim();
  if (note) {
    const parsed = parseLocalCaptureText(note, anchorDate);
    return { ...parsed, modality, sourceRef: null };
  }
  const recent = recent7Keys(anchorDate);
  const label = isAudio ? `语音记账（${file.name}）` : `小票识别（${file.name}）`;
  return {
    amount: isAudio ? 20 : 38.5,
    merchant: isAudio ? '语音记账商户' : '小票识别商户',
    occurredAt: anchorDate === deviceDateKey() ? deviceNowIso() : `${recent[recent.length - 1] ?? anchorDate}T12:00:00+08:00`,
    direction: 'expense',
    confidence: 0.72,
    rawText: label,
    modality,
    sourceRef: null,
  };
}
