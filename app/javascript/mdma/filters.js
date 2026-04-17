import { clamp } from "mdma/util";

// Builds a filter unit with a consistent `{ input, output, nodes, freqParam?, qParam? }` shape.
// Custom filters (comb/flanger/phaser) do not expose AudioParams for modulation.
export function buildFilter(ctx, type, freq, Q) {
  const f = clamp(freq, 20, 20000);
  const q = clamp(Q, 0.1, 30);
  const native = ["lowpass", "highpass", "bandpass", "notch", "allpass"];

  if (native.includes(type)) {
    const n = ctx.createBiquadFilter();
    n.type = type;
    n.frequency.value = f;
    n.Q.value = q;
    return { input: n, output: n, nodes: [n], freqParam: n.frequency, qParam: n.Q };
  }

  if (type === "comb") {
    const input = ctx.createGain();
    const output = ctx.createGain();
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 1 / Math.max(20, f);
    const fb = ctx.createGain();
    fb.gain.value = Math.min(0.85, q / 25);
    input.connect(output);
    input.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(output);
    return { input, output, nodes: [input, output, delay, fb] };
  }

  if (type === "flanger") {
    const input = ctx.createGain();
    const output = ctx.createGain();
    const delay = ctx.createDelay(0.05);
    const base = 0.005;
    delay.delayTime.value = base;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = Math.max(0.05, f / 200);
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.003;
    lfo.connect(lfoGain);
    lfoGain.connect(delay.delayTime);
    const fb = ctx.createGain();
    fb.gain.value = Math.min(0.85, q / 20);
    input.connect(output);
    input.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(output);
    try { lfo.start(); } catch {}
    return { input, output, nodes: [input, output, delay, lfo, lfoGain, fb] };
  }

  if (type === "phaser") {
    const input = ctx.createGain();
    const output = ctx.createGain();
    const stages = [];
    for (let i = 0; i < 4; i++) {
      const ap = ctx.createBiquadFilter();
      ap.type = "allpass";
      ap.frequency.value = f;
      stages.push(ap);
    }
    const lfo = ctx.createOscillator();
    lfo.frequency.value = Math.max(0.05, f / 400);
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = Math.max(1, f * 0.3); // cents
    lfo.connect(lfoGain);
    stages.forEach(s => lfoGain.connect(s.detune));
    input.connect(stages[0]);
    for (let i = 0; i < stages.length - 1; i++) stages[i].connect(stages[i + 1]);
    stages[stages.length - 1].connect(output);
    input.connect(output); // dry path for mix
    try { lfo.start(); } catch {}
    return { input, output, nodes: [input, output, lfo, lfoGain, ...stages] };
  }

  // Fallback: pass-through
  const pass = ctx.createGain();
  return { input: pass, output: pass, nodes: [pass] };
}

export function effectiveQ(synth) {
  if (!synth.resonance) return synth.filterQ;
  return Math.min(30, synth.filterQ + (synth.resonanceAmt || 0) * 25);
}
