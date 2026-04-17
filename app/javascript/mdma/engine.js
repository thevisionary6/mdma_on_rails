import { buildFilter, effectiveQ } from "mdma/filters";
import { applyModulation } from "mdma/modulation";
import { flattenPattern, parsePattern } from "mdma/pattern";
import { buildPostFx } from "mdma/post_fx";
import { midiToFreq } from "mdma/util";

// Engine manages one real-time AudioContext. The offline renderer uses the same
// voice + fx building blocks by passing an OfflineAudioContext via buildOfflineGraph.
export class Engine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.limiter = null;
    this.postFxInput = null;
    this.scheduledNodes = [];
    this.stopTimer = null;
    this.isPlaying = false;
    this.masterVol = 0.3;
    this.currentPostFxCfg = null;
  }

  async ensureCtx() {
    if (this.ctx) { await this.ctx.resume(); return this.ctx; }
    const AC = window.AudioContext || window.webkitAudioContext;
    this.ctx = new AC();
    await this.ctx.resume();
    return this.ctx;
  }

  _buildOutputChain(ctx, postFxCfg) {
    const master = ctx.createGain();
    master.gain.value = this.masterVol;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.ratio.value = 20;
    limiter.knee.value = 3;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.1;
    const fx = buildPostFx(ctx, postFxCfg);
    fx.output.connect(master);
    master.connect(limiter);
    limiter.connect(ctx.destination);
    return { postFxInput: fx.input, master, limiter, extraNodes: fx.nodes };
  }

  async play(state) {
    this.stop();
    const ctx = await this.ensureCtx();
    const chain = this._buildOutputChain(ctx, state.postFx);
    this.postFxInput = chain.postFxInput;
    this.master = chain.master;
    this.limiter = chain.limiter;
    this.currentPostFxCfg = state.postFx;
    this.scheduledNodes.push(chain.master, chain.limiter, ...chain.extraNodes);

    const t0 = ctx.currentTime + 0.05;
    const totalDur = scheduleVoices(ctx, this.postFxInput, state, t0, this.scheduledNodes);
    this.isPlaying = true;

    const tail = (state.postFx.reverbEnabled ? state.postFx.reverbDecay : 0) +
                 (state.postFx.delayEnabled ? 2 : 0) + 0.5;
    this.stopTimer = setTimeout(() => this.stop(), (totalDur + tail + 0.1) * 1000);
  }

  stop() {
    if (this.stopTimer) { clearTimeout(this.stopTimer); this.stopTimer = null; }
    for (const n of this.scheduledNodes) {
      try { if (typeof n.stop === "function") n.stop(); } catch {}
      try { n.disconnect(); } catch {}
    }
    this.scheduledNodes = [];
    this.isPlaying = false;
  }

  setMasterVol(v) {
    this.masterVol = v;
    if (this.master) this.master.gain.value = v;
  }
}

// Spawn a single voice. Returns nothing; all created nodes are pushed to tracker.
export function spawnVoice(ctx, output, synth, midi, startTime, duration, tracker, state) {
  const osc = ctx.createOscillator();
  osc.type = synth.waveform || "sine";
  const freq = midiToFreq(midi);
  osc.frequency.value = freq;

  const fu = buildFilter(ctx, synth.filterType, synth.filterFreq, effectiveQ(synth));
  const amp = ctx.createGain();
  amp.gain.value = synth.amp;

  // Click-guard gain: micro attack/release so voices never pop.
  const guard = ctx.createGain();
  guard.gain.setValueAtTime(0, startTime);
  guard.gain.linearRampToValueAtTime(1, startTime + 0.0015);
  const end = startTime + duration;
  guard.gain.setValueAtTime(1, Math.max(startTime + 0.0015, end - 0.002));
  guard.gain.linearRampToValueAtTime(0, end);

  osc.connect(fu.input);
  fu.output.connect(amp);
  amp.connect(guard);
  guard.connect(output);
  osc.start(startTime);
  osc.stop(end + 0.05);

  tracker.push(osc, amp, guard, ...fu.nodes);

  // Apply modulations.
  const routings = (state.routings || []).filter(r => !r.bypass && r.targetSynthId === synth.id);
  const paramMap = {
    amp: amp.gain,
    pitch: osc.detune,
    filterFreq: fu.freqParam || null,
    filterQ: fu.qParam || null,
  };
  for (const r of routings) {
    const src = (state.modSources || []).find(s => s.id === r.sourceId);
    if (!src) continue;
    const param = paramMap[r.targetParam];
    if (!param) continue;
    applyModulation(ctx, param, r, src, startTime, duration, freq, state.synths, synth, tracker);
  }
}

// Schedule the whole schedule list against the graph. Returns total duration.
export function scheduleVoices(ctx, output, state, startAt, tracker) {
  let cursor = startAt;
  for (const entry of state.schedule || []) {
    const cycle = (state.cycles || []).find(c => c.id === entry.cycleId);
    if (!cycle) continue;
    const synth = (state.synths || []).find(s => s.id === cycle.synthId);
    if (!synth) continue;
    const steps = cycle.pattern || parsePattern(cycle.patternStr);
    const flat = flattenPattern(steps);
    const repeats = Math.max(1, entry.repeats | 0);
    const cycleDur = Math.max(0.01, entry.cycleDuration);
    for (let i = 0; i < repeats; i++) {
      const base = cursor + i * cycleDur;
      for (const ev of flat) {
        const t = base + ev.startFrac * cycleDur;
        const dur = ev.durFrac * cycleDur;
        const e = ev.event;
        if (e.kind === "note") {
          spawnVoice(ctx, output, synth, e.midi, t, dur, tracker, state);
        } else if (e.kind === "chord") {
          for (const n of e.notes) spawnVoice(ctx, output, synth, n, t, dur, tracker, state);
        }
        // rest: skip
      }
    }
    cursor += repeats * cycleDur;
  }
  return cursor - startAt;
}
