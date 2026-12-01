/** 打包单声道 16-bit PCM，供现有录音上传接口直接识别。 */
export function microphoneWav(samples: Int16Array, sampleRate: number): File {
  const headerSize = 44;
  const wav = new DataView(new ArrayBuffer(headerSize + samples.byteLength));
  wav.setUint32(0, 0x52494646); // RIFF
  wav.setUint32(4, wav.byteLength - 8, true);
  wav.setUint32(8, 0x57415645); // WAVE
  wav.setUint32(12, 0x666d7420); // fmt
  wav.setUint32(16, 16, true);
  wav.setUint16(20, 1, true); // PCM
  wav.setUint16(22, 1, true);
  wav.setUint32(24, sampleRate, true);
  wav.setUint32(28, sampleRate * 2, true);
  wav.setUint16(32, 2, true);
  wav.setUint16(34, 16, true);
  wav.setUint32(36, 0x64617461); // data
  wav.setUint32(40, samples.byteLength, true);
  samples.forEach((sample, index) => wav.setInt16(headerSize + index * 2, sample, true));
  return new File([wav.buffer], '网页录音.wav', { type: 'audio/wav' });
}
