import { buildFilter, effectiveQ } from "mdma/filters";
import { applyCurve, clamp } from "mdma/util";

// Returns the scale value used for a given target param.
function baseForTarget(synth, target) {
  switch (target) {
    case "amp":        return Math.abs(synth.amp);
    case "pitch":      return 100; // cents per semitone
    case "filterFreq": return Math.abs(synth.filterFreq);
    case "filterQ":    return Math.abs(synth.filterQ);
    default:           return 1;
  }
}

// Apply a routing's modulation source to an AudioParam for the voice lifetime.
// `tracker` collects every created node for cleanup.
export function applyModulation(ctx, param, routing, source, startTime, duration, carrierFreq, allSynths, synth, tracker) {
  if (!param) return;
  const scale = baseForTarget(synth, routing.targetParam) * routing.depth;
  const end = startTime + duration;

  if (source.type === "envelope") {
    // Scale ADSR as fractions of note duration.
    const a = clamp(source.attack  ?? 0.01, 0.001, 1) * duration;
    const d = clamp(source.decay   ?? 0.2, 0.001, 1) * duration;
    const r = clamp(source.release ?? 0.2, 0.001, 1) * duration;
    const s = clamp(source.sustain ?? 0.5, 0, 1);
    const peak  = applyCurve(routing.curve, 1) * scale;
    const susVal = applyCurve(routing.curve, s) * scale;
    // Additive: schedule on top of the existing base value via setTargetAtTime-style ramps
    const t0 = startTime;
    param.setValueAtTime(param.value, t0);
    param.linearRampToValueAtTime(param.value + peak, t0 + a);
    param.linearRampToValueAtTime(param.value + susVal, t0 + a + d);
    param.linearRampToValueAtTime(param.value, end + r);
    return;
  }

  if (source.type === "lfo") {
    const osc = ctx.createOscillator();
    osc.type = source.lfoWaveform || "sine";
    osc.frequency.value = clamp(source.rate ?? 1, 0.1, 30);
    const g = ctx.createGain();
    g.gain.value = scale;
    osc.connect(g).connect(param);
    osc.start(startTime);
    osc.stop(end + 0.05);
    tracker.push(osc, g);
    return;
  }

  if (source.type === "audio-rate") {
    const osc = ctx.createOscillator();
    osc.type = source.arWaveform || "sine";
    const freq = source.freqMatch
      ? carrierFreq * (source.arRatio ?? 1)
      : clamp(source.arFreq ?? 200, 20, 4000);
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = scale;
    osc.connect(g).connect(param);
    osc.start(startTime);
    osc.stop(end + 0.05);
    tracker.push(osc, g);
    return;
  }

  if (source.type === "synth-op") {
    const opSynth = (allSynths || []).find(s => s.id === source.synthId);
    if (!opSynth) { console.warn("synth-op missing operator", source); return; }
    const osc = ctx.createOscillator();
    osc.type = opSynth.waveform || "sine";
    const freq = source.freqMatch
      ? carrierFreq * (source.arRatio ?? 1)
      : clamp(source.arFreq ?? 200, 20, 4000);
    osc.frequency.value = freq;
    const ampGain = ctx.createGain();
    ampGain.gain.value = opSynth.amp;
    osc.connect(ampGain);
    let tail = ampGain;
    const native = ["lowpass", "highpass", "bandpass", "notch", "allpass"];
    if (native.includes(opSynth.filterType)) {
      const fu = buildFilter(ctx, opSynth.filterType, opSynth.filterFreq, effectiveQ(opSynth));
      ampGain.connect(fu.input);
      tail = fu.output;
      tracker.push(...fu.nodes);
    }
    const g = ctx.createGain();
    g.gain.value = scale;
    tail.connect(g).connect(param);
    osc.start(startTime);
    osc.stop(end + 0.1);
    tracker.push(osc, ampGain, g);
    return;
  }

  if (source.type === "random") {
    const rate = clamp(source.rate ?? 4, 0.1, 50);
    const steps = Math.max(1, Math.floor(duration * rate));
    const step = duration / steps;
    for (let i = 0; i < steps; i++) {
      const v = (Math.random() * 2 - 1);
      const mag = applyCurve(routing.curve, Math.abs(v)) * Math.sign(v) * scale;
      param.setValueAtTime(param.value + mag, startTime + i * step);
    }
    return;
  }
}
