import { buildPostFx } from "mdma/post_fx";
import { scheduleVoices } from "mdma/engine";

// Render the current state offline to an AudioBuffer, then encode as 16-bit PCM WAV.
export async function renderWav(state, masterVol, onProgress) {
  const sampleRate = 44100;
  // Total duration of schedule
  let total = 0;
  for (const entry of state.schedule || []) {
    total += Math.max(1, entry.repeats | 0) * Math.max(0.01, entry.cycleDuration);
  }
  const tail = (state.postFx.reverbEnabled ? state.postFx.reverbDecay : 0) +
               (state.postFx.delayEnabled ? 2 : 0) + 0.5;
  total = total + tail;
  if (total < 0.5) total = 0.5;

  const offline = new OfflineAudioContext(2, Math.ceil(total * sampleRate), sampleRate);

  // Build master + limiter + post FX graph in offline ctx
  const master = offline.createGain();
  master.gain.value = masterVol;
  const limiter = offline.createDynamicsCompressor();
  limiter.threshold.value = -3; limiter.ratio.value = 20; limiter.knee.value = 3;
  limiter.attack.value = 0.003; limiter.release.value = 0.1;
  const fx = buildPostFx(offline, state.postFx);
  fx.output.connect(master);
  master.connect(limiter);
  limiter.connect(offline.destination);

  const tracker = [];
  scheduleVoices(offline, fx.input, state, 0.05, tracker);

  if (typeof onProgress === "function") onProgress(0);
  const buf = await offline.startRendering();
  if (typeof onProgress === "function") onProgress(100);
  return encodeWav(buf);
}

export function encodeWav(buf) {
  const numCh = buf.numberOfChannels;
  const sr = buf.sampleRate;
  const numFrames = buf.length;
  const dataSize = numFrames * numCh * 2;
  const header = 44;
  const ab = new ArrayBuffer(header + dataSize);
  const view = new DataView(ab);

  function wstr(offset, str) {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  }

  wstr(0, "RIFF");
  view.setUint32(4, header + dataSize - 8, true);
  wstr(8, "WAVE");
  wstr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * numCh * 2, true);
  view.setUint16(32, numCh * 2, true);
  view.setUint16(34, 16, true);
  wstr(36, "data");
  view.setUint32(40, dataSize, true);

  const channels = [];
  for (let c = 0; c < numCh; c++) channels.push(buf.getChannelData(c));

  let off = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numCh; c++) {
      let x = channels[c][i];
      if (x < -1) x = -1; if (x > 1) x = 1;
      const v = x < 0 ? x * 32768 : x * 32767;
      view.setInt16(off, v | 0, true);
      off += 2;
    }
  }
  return new Blob([ab], { type: "audio/wav" });
}

export function triggerDownload(blob) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `mdma-${stamp}.wav`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
