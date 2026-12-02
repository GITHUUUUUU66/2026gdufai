<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
import processorUrl from './microphone-processor.js?url&no-inline';
import { microphoneWav } from './microphoneWav';

const props = defineProps<{ disabled: boolean }>();
const emit = defineEmits<{ recorded: [file: File]; working: [working: boolean] }>();
const maxSeconds = 30;
const sampleRate = 24000;
const phase = ref<'idle' | 'requesting' | 'recording' | 'finishing'>('idle');
const error = ref('');
interface Recording {
  context: AudioContext;
  stream?: MediaStream;
  node?: AudioWorkletNode;
  timer?: ReturnType<typeof setTimeout>;
}
let current: Recording | undefined;

function release(recording = current): void {
  if (!recording || current !== recording) return;
  current = undefined;
  clearTimeout(recording.timer);
  if (recording.node) {
    recording.node.port.close();
    recording.node.disconnect();
  }
  recording.stream?.getTracks().forEach(track => track.stop());
  void recording.context.close().catch(() => {});
  phase.value = 'idle';
}

watch(phase, value => emit('working', value !== 'idle'), { flush: 'sync' });
watch(() => props.disabled, disabled => { if (disabled) release(); });
onBeforeUnmount(() => release());

function fail(recording: Recording, message: string): void {
  if (recording !== current) return;
  release(recording);
  error.value = message;
}

function stop(): void {
  const recording = current;
  if (!recording?.node || phase.value !== 'recording') return;
  phase.value = 'finishing';
  clearTimeout(recording.timer);
  recording.node.port.postMessage('stop');
  recording.timer = setTimeout(() => fail(recording, '未能保存录音，请重录或上传文件。'), 2000);
}

async function start(): Promise<void> {
  if (current || props.disabled) return;
  error.value = '';
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia ||
      typeof AudioContext === 'undefined' || typeof AudioWorkletNode === 'undefined') {
    error.value = '网页录音需要 HTTPS 和支持录音的浏览器，也可以直接上传音频文件。';
    return;
  }
  let recording: Recording | undefined;
  try {
    const context = new AudioContext({ sampleRate });
    recording = { context };
    current = recording;
    phase.value = 'requesting';
    const ready = context.resume();
    void ready.catch(() => {});
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (current !== recording) { stream.getTracks().forEach(track => track.stop()); return; }
    recording.stream = stream;
    await Promise.all([ready, context.audioWorklet.addModule(processorUrl)]);
    if (current !== recording) return;
    const session = recording;
    const node = new AudioWorkletNode(context, 'ledger-microphone', {
      channelCount: 1, channelCountMode: 'explicit',
      processorOptions: { sampleLimit: maxSeconds * context.sampleRate },
    });
    session.node = node;
    node.onprocessorerror = () => fail(session, '录音中断，请重录或上传文件。');
    node.port.onmessage = ({ data }: MessageEvent<Int16Array>) => {
      if (current !== session) return;
      release(session);
      if (data.length === 0) { error.value = '没有录到音频，请检查麦克风后重试。'; return; }
      emit('recorded', microphoneWav(data, context.sampleRate));
    };
    context.createMediaStreamSource(stream).connect(node).connect(context.destination);
    phase.value = 'recording';
    session.timer = setTimeout(stop, maxSeconds * 1000);
  } catch (cause) {
    if (recording && recording !== current) return;
    release(recording);
    error.value = cause instanceof DOMException && cause.name === 'NotAllowedError'
      ? '麦克风权限未开启。请在浏览器设置中允许访问，或上传音频文件。'
      : '无法开始录音，请检查麦克风后重试，或上传音频文件。';
  }
}
</script>

<template>
  <div class="microphone">
    <button v-if="phase === 'idle'" type="button" class="mic-btn" :disabled="disabled" @click="start">麦克风录音</button>
    <template v-else-if="phase === 'recording'">
      <button type="button" class="mic-btn mic-stop" @click="stop">结束录音</button>
      <button type="button" class="mic-btn" @click="release()">取消录音</button>
      <span role="status">录音中，最长 {{ maxSeconds }} 秒</span>
    </template>
    <template v-else>
      <button type="button" class="mic-btn" @click="release()">取消录音</button>
      <span role="status">{{ phase === 'requesting' ? '正在请求麦克风权限…' : '正在保存录音…' }}</span>
    </template>
    <p v-if="error" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.microphone { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2); }
.mic-btn { min-height: var(--size-touch); padding: var(--space-2) var(--space-3); border: var(--border-width) solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface); font: inherit; font-size: var(--text-sm); cursor: pointer; }
.mic-stop { color: var(--color-danger); border-color: var(--color-danger); }
.microphone p { margin: 0; color: var(--color-danger); font-size: var(--text-sm); }
</style>
