import { uid } from "mdma/util";
import { parsePattern } from "mdma/pattern";

// Default Post FX config — matches spec defaults; all stages disabled at boot.
export function defaultPostFx() {
  return {
    postFilterEnabled: false, postFilterType: "lowpass", postFilterFreq: 2000, postFilterQ: 1,
    delayEnabled: false, delayTime: 0.25, delayFeedback: 0.4, delayMix: 0.3,
    echoEnabled: false, echoTime: 0.3, echoMix: 0.3,
    mbcEnabled: false,
    mbcLoThreshold: -24, mbcLoRatio: 3, mbcLoGain: 0,
    mbcMidThreshold: -24, mbcMidRatio: 3, mbcMidGain: 0,
    mbcHiThreshold: -24, mbcHiRatio: 3, mbcHiGain: 0,
    sat1Enabled: false, sat1Type: "soft", sat1Drive: 2, sat1Mix: 0.5,
    sat2Enabled: false, sat2Type: "soft", sat2Drive: 2, sat2Mix: 0.5,
    reverbEnabled: false, reverbDecay: 2, reverbSize: 0.5, reverbMix: 0.3
  };
}

export function makeSynth(overrides = {}) {
  return {
    id: uid(), name: "Synth", waveform: "sawtooth",
    amp: 0.6, phase: 0,
    filterType: "lowpass", filterFreq: 1200, filterQ: 1,
    resonance: false, resonanceAmt: 0,
    ...overrides
  };
}

export function makeModSource(type, overrides = {}) {
  const base = { id: uid(), type, name: type };
  switch (type) {
    case "envelope":  return { ...base, attack: 0.01, decay: 0.2, sustain: 0.5, release: 0.2, ...overrides };
    case "lfo":       return { ...base, rate: 4, lfoWaveform: "sine", ...overrides };
    case "audio-rate":return { ...base, arWaveform: "sine", freqMatch: true, arRatio: 2, arFreq: 200, ...overrides };
    case "synth-op":  return { ...base, synthId: "", freqMatch: true, arRatio: 2, arFreq: 200, ...overrides };
    case "random":    return { ...base, rate: 4, ...overrides };
    default:          return base;
  }
}

export function makeRouting(overrides = {}) {
  return {
    id: uid(), sourceId: "", targetSynthId: "", targetParam: "amp",
    depth: 0.5, curve: "linear", bypass: false, ...overrides
  };
}

export function makeCycle(synthId, overrides = {}) {
  const patternStr = overrides.patternStr ?? "60 62 64 ~ 67";
  return {
    id: uid(), name: "Cycle", synthId,
    patternStr, pattern: parsePattern(patternStr), ...overrides
  };
}

export function makeScheduleEntry(cycleId, overrides = {}) {
  return { id: uid(), cycleId, repeats: 2, cycleDuration: 2.0, ...overrides };
}

// Build an initial demo state so the app shows something useful on first load.
export function defaultState() {
  const s1 = makeSynth({ name: "Lead", waveform: "sawtooth", filterFreq: 1800, filterQ: 2 });
  const s2 = makeSynth({ name: "Bass", waveform: "square", amp: 0.55, filterFreq: 700 });
  const env = makeModSource("envelope", { name: "Amp Env", attack: 0.02, decay: 0.3, sustain: 0.2, release: 0.2 });
  const lfo = makeModSource("lfo", { name: "Vibrato", rate: 5, lfoWaveform: "sine" });
  const r1 = makeRouting({ sourceId: env.id, targetSynthId: s1.id, targetParam: "amp", depth: -0.8, curve: "exp" });
  const r2 = makeRouting({ sourceId: lfo.id, targetSynthId: s1.id, targetParam: "pitch", depth: 0.2 });
  const cyc = makeCycle(s1.id, { name: "Hook", patternStr: "60 62 [64 67] 72,67,64 ~" });
  const sch = makeScheduleEntry(cyc.id, { repeats: 2, cycleDuration: 2.4 });
  return {
    synths: [s1, s2],
    modSources: [env, lfo],
    routings: [r1, r2],
    cycles: [cyc],
    schedule: [sch],
    postFx: defaultPostFx(),
    activeTab: "synths",
    masterVol: 0.3
  };
}

// Cascade deletion helpers — mutate and return new arrays.
export function cascadeAfterSynthDelete(state, deletedId) {
  state.routings = state.routings.filter(r => r.targetSynthId !== deletedId);
  state.modSources = state.modSources.map(m =>
    m.type === "synth-op" && m.synthId === deletedId ? { ...m, synthId: "" } : m
  );
  const firstId = state.synths[0]?.id || "";
  state.cycles = state.cycles.map(c => c.synthId === deletedId ? { ...c, synthId: firstId } : c);
  return state;
}

export function cascadeAfterModSourceDelete(state, deletedId) {
  state.routings = state.routings.filter(r => r.sourceId !== deletedId);
  return state;
}

export function cascadeAfterCycleDelete(state, deletedId) {
  state.schedule = state.schedule.filter(e => e.cycleId !== deletedId);
  return state;
}
