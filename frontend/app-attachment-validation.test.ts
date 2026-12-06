import { expect, it, vi } from 'vitest';
import ChatComposer from './src/components/chat/ChatComposer.vue';
import CaptureAttachmentEntry from './src/components/capture/CaptureAttachmentEntry.vue';
import CaptureRecognizer from './src/components/capture/CaptureRecognizer.vue';
import { MAX_AUDIO_BYTES, MAX_IMAGE_BYTES, validateAttachment } from './src/utils/attachment';
import { allNodes, dispatch, findNode, mountUi, visibleText } from './test-support/app-renderer';

function fakeFile(name: string, type: string, size: number): File {
  const file = new File(['fixture'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

it('图片超过 10MB、音频超过 15MB、0 字节空文件或类型不支持时给出可读错误', () => {
  expect(validateAttachment(fakeFile('empty.png', 'image/png', 0))).toBe('文件为空，请选择非空图片或音频');
  expect(validateAttachment(fakeFile('ok.png', 'image/png', MAX_IMAGE_BYTES))).toBeNull();
  expect(validateAttachment(fakeFile('big.jpg', 'image/jpeg', MAX_IMAGE_BYTES + 1))).toBe('图片不能超过 10MB');
  expect(validateAttachment(fakeFile('ok.wav', 'audio/wav', MAX_AUDIO_BYTES))).toBeNull();
  expect(validateAttachment(fakeFile('big.m4a', 'audio/mp4', MAX_AUDIO_BYTES + 1))).toBe('音频不能超过 15MB');
  expect(validateAttachment(fakeFile('note.pdf', 'application/pdf', 100))).toContain('仅支持');
});

it('浏览器缺失 MIME 时按扩展名兜底，.jpeg 与 .jpg 行为一致', () => {
  expect(validateAttachment(fakeFile('ok.jpeg', '', MAX_IMAGE_BYTES))).toBeNull();
  expect(validateAttachment(fakeFile('ok.jpg', '', MAX_IMAGE_BYTES))).toBeNull();
  expect(validateAttachment(fakeFile('empty.jpeg', '', 0))).toBe('文件为空，请选择非空图片或音频');
  expect(validateAttachment(fakeFile('note.pdf', '', 100))).toContain('仅支持');
});

it('聊天上传超大图片时阻止提交并提示', async () => {
  const submitted = vi.fn();
  const ui = mountUi(ChatComposer, { modelValue: '', busy: false, onSubmitAttachment: submitted });
  try {
    const input = allNodes(ui.root).find(node => node.kind === 'input' && node.props.type === 'file')!;
    Object.assign(input, { files: [fakeFile('big.png', 'image/png', MAX_IMAGE_BYTES + 1)] });
    await dispatch(input, 'change');
    expect(visibleText(ui.root)).toContain('图片不能超过 10MB');
    const form = allNodes(ui.root).find(node => node.kind === 'form')!;
    await dispatch(form, 'submit');
    expect(submitted).not.toHaveBeenCalled();
  } finally {
    ui.unmount();
  }
});

it('演示模式选择不支持的类型时不生成草稿', async () => {
  const drafts = vi.fn();
  const ui = mountUi(CaptureAttachmentEntry, { onDrafts: drafts });
  try {
    const input = findNode(ui.root, 'cap-file');
    Object.assign(input, { files: [fakeFile('note.pdf', 'application/pdf', 100)] });
    await dispatch(input, 'change');
    expect(visibleText(ui.root)).toContain('仅支持');
    const button = allNodes(ui.root).filter(node => node.kind === 'button').at(-1)!;
    expect(button.props.disabled).toBe(true);
    await dispatch(button, 'click');
    expect(drafts).not.toHaveBeenCalled();
  } finally {
    ui.unmount();
  }
});

it('识别入口选择超大音频时不发起上传', async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
  const ui = mountUi(CaptureRecognizer, { disabled: false, onDrafts: vi.fn() });
  try {
    const input = findNode(ui.root, 'cap-file');
    Object.assign(input, { files: [fakeFile('big.wav', 'audio/wav', MAX_AUDIO_BYTES + 1)] });
    await dispatch(input, 'change');
    expect(visibleText(ui.root)).toContain('音频不能超过 15MB');
    await dispatch(allNodes(ui.root).find(node => node.kind === 'form')!, 'submit');
    expect(fetchMock).not.toHaveBeenCalled();
  } finally {
    ui.unmount();
    vi.unstubAllGlobals();
  }
});
