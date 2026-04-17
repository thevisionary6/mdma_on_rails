import { buildFilter } from "mdma/filters";
import { clamp } from "mdma/util";

function softCurve(drive) {
  const n = 1024;
  const arr = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    arr[i] = Math.tanh(x * drive);
  }
  return arr;
}

function hardCurve(drive) {
  const n = 1024;
  const arr = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    arr[i] = Math.max(-1, Math.min(1, x * drive));
  }
  return arr;
}

function buildIR(ctx, decay, size) {
  const length = Math.max(0.1, decay) * ctx.sampleRate;
  const buf = ctx.createBuffer(2, Math.floor(length), ctx.sampleRate);
  const power = 2 + (1 - clamp(size, 0, 1)) * 6;
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) {
      const t = i / d.length;
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, power);
    }
  }
  return buf;
}

// Build the Post FX chain. Returns { input, output, nodes }.
export function buildPostFx(ctx, cfg) {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const nodes = [input, output];

  let cursor = input;

  const stageMix = (wetProcessor, mixAmount) => {
    const mixNode = ctx.createGain();
    const dry = ctx.createGain();
    const wet = ctx.createGain();
    const m = clamp(mixAmount, 0, 1);
    dry.gain.value = 1 - m;
    wet.gain.value = m;
    cursor.connect(dry).connect(mixNode);
    cursor.connect(wetProcessor.input);
    wetProcessor.output.connect(wet).connect(mixNode);
    nodes.push(mixNode, dry, wet, ...wetProcessor.nodes);
    cursor = mixNode;
  };

  if (cfg.postFilterEnabled) {
    const fu = buildFilter(ctx, cfg.postFilterType, cfg.postFilterFreq, cfg.postFilterQ);
    cursor.connect(fu.input);
    nodes.push(...fu.nodes);
    cursor = fu.output;
  }

  if (cfg.delayEnabled) {
    const dIn = ctx.createGain();
    const dOut = ctx.createGain();
    const dly = ctx.createDelay(2.1);
    dly.delayTime.value = clamp(cfg.delayTime, 0.01, 2);
    const fb = ctx.createGain();
    fb.gain.value = clamp(cfg.delayFeedback, 0, 0.92);
    dIn.connect(dly);
    dly.connect(fb);
    fb.connect(dly);
    dly.connect(dOut);
    stageMix({ input: dIn, output: dOut, nodes: [dIn, dOut, dly, fb] }, cfg.delayMix);
  }

  if (cfg.echoEnabled) {
    const eIn = ctx.createGain();
    const eOut = ctx.createGain();
    const t = clamp(cfg.echoTime, 0.01, 2);
    const taps = [];
    [[1, 1.0], [0.5, 0.5], [0.25, 0.25]].forEach(([mult, amp]) => {
      const d = ctx.createDelay(2.1);
      d.delayTime.value = t * mult;
      const g = ctx.createGain();
      g.gain.value = amp;
      eIn.connect(d).connect(g).connect(eOut);
      taps.push(d, g);
    });
    stageMix({ input: eIn, output: eOut, nodes: [eIn, eOut, ...taps] }, cfg.echoMix);
  }

  if (cfg.mbcEnabled) {
    const cIn = ctx.createGain();
    const cOut = ctx.createGain();
    const bands = [
      { lp: 250, hp: null, thr: cfg.mbcLoThreshold, rat: cfg.mbcLoRatio, gain: cfg.mbcLoGain },
      { lp: 4000, hp: 250, thr: cfg.mbcMidThreshold, rat: cfg.mbcMidRatio, gain: cfg.mbcMidGain },
      { lp: null, hp: 4000, thr: cfg.mbcHiThreshold, rat: cfg.mbcHiRatio, gain: cfg.mbcHiGain }
    ];
    const bandNodes = [];
    bands.forEach(b => {
      let entry = cIn;
      if (b.hp != null) {
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.value = b.hp;
        cIn.connect(hp);
        entry = hp;
        bandNodes.push(hp);
      }
      if (b.lp != null) {
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = b.lp;
        if (entry === cIn) cIn.connect(lp); else entry.connect(lp);
        entry = lp;
        bandNodes.push(lp);
      }
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = clamp(b.thr, -60, 0);
      comp.ratio.value = clamp(b.rat, 1, 20);
      comp.knee.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.1;
      const mk = ctx.createGain();
      mk.gain.value = Math.pow(10, clamp(b.gain, -12, 12) / 20);
      entry.connect(comp).connect(mk).connect(cOut);
      bandNodes.push(comp, mk);
    });
    cursor.connect(cIn);
    cursor = cOut;
    nodes.push(cIn, cOut, ...bandNodes);
  }

  const addSat = (enabled, stype, drive, mix) => {
    if (!enabled) return;
    const sIn = ctx.createGain();
    const sOut = ctx.createGain();
    const shaper = ctx.createWaveShaper();
    shaper.oversample = "4x";
    shaper.curve = stype === "hard" ? hardCurve(drive) : softCurve(drive);
    sIn.connect(shaper).connect(sOut);
    stageMix({ input: sIn, output: sOut, nodes: [sIn, sOut, shaper] }, mix);
  };
  addSat(cfg.sat1Enabled, cfg.sat1Type, cfg.sat1Drive, cfg.sat1Mix);
  addSat(cfg.sat2Enabled, cfg.sat2Type, cfg.sat2Drive, cfg.sat2Mix);

  if (cfg.reverbEnabled) {
    const rIn = ctx.createGain();
    const rOut = ctx.createGain();
    const conv = ctx.createConvolver();
    conv.buffer = buildIR(ctx, cfg.reverbDecay, cfg.reverbSize);
    rIn.connect(conv).connect(rOut);
    stageMix({ input: rIn, output: rOut, nodes: [rIn, rOut, conv] }, cfg.reverbMix);
  }

  cursor.connect(output);
  return { input, output, nodes };
}
