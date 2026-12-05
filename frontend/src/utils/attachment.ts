/** 与后端 `capture/storage.ts` 的 MIME 白名单和体积上限保持一致。 */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 15 * 1024 * 1024;

type AttachmentKind = 'image' | 'voice';

const MIME_KIND: Readonly<Record<string, AttachmentKind>> = {
  'image/jpeg': 'image',
  'image/jpg': 'image',
  'image/png': 'image',
  'image/webp': 'image',
  'audio/webm': 'voice',
  'audio/wav': 'voice',
  'audio/x-wav': 'voice',
  'audio/mpeg': 'voice',
  'audio/mp3': 'voice',
  'audio/mp4': 'voice',
  'audio/m4a': 'voice',
  'audio/x-m4a': 'voice',
  'audio/ogg': 'voice'
};

const EXT_KIND: Readonly<Record<string, AttachmentKind>> = {
  '.jpg': 'image',
  '.jpeg': 'image',
  '.png': 'image',
  '.webp': 'image',
  '.webm': 'voice',
  '.wav': 'voice',
  '.mp3': 'voice',
  '.m4a': 'voice',
  '.ogg': 'voice'
};

const UNSUPPORTED = '仅支持 JPG/PNG/WebP 图片或 WAV/MP3/M4A/WebM/OGG 音频';

function extensionOf(name: string): string {
  const index = name.lastIndexOf('.');
  return index < 0 ? '' : name.slice(index).toLowerCase();
}

/**
 * 返回附件校验错误；`null` 表示可以上传。
 * 浏览器缺失 MIME 时按扩展名兜底，其余情况严格按后端 MIME 白名单判断。
 */
export function validateAttachment(file: File): string | null {
  const mime = file.type.split(';')[0]?.trim().toLowerCase() ?? '';
  const kind = mime === '' ? EXT_KIND[extensionOf(file.name)] : MIME_KIND[mime];
  if (kind === undefined) {
    return UNSUPPORTED;
  }
  if (file.size <= 0) {
    return '文件为空，请选择非空图片或音频';
  }
  if (kind === 'image' && file.size > MAX_IMAGE_BYTES) {
    return '图片不能超过 10MB';
  }
  if (kind === 'voice' && file.size > MAX_AUDIO_BYTES) {
    return '音频不能超过 15MB';
  }
  return null;
}
