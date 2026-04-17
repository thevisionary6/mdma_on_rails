import { h, rangeRow, selectRow, switchRow, textRow, iconButton } from "mdma/ui";
import { parsePattern, flattenPattern } from "mdma/pattern";
import { midiName } from "mdma/util";
import { makeSynth, makeModSource, makeRouting, makeCycle, makeScheduleEntry,
         cascadeAfterSynthDelete, cascadeAfterModSourceDelete, cascadeAfterCycleDelete } from "mdma/state";

const WAVEFORMS = ["sine", "square", "sawtooth", "triangle"];
const FILTERS   = ["lowpass", "highpass", "bandpass", "notch", "allpass", "comb", "flanger", "phaser"];
const CURVES    = ["linear", "exp", "log", "s-curve"];
const PARAMS    = [["amp", "Amp"], ["pitch", "Pitch"], ["filterFreq", "Filter Freq"], ["filterQ", "Filter Q"]];
const MOD_TYPES = [["envelope", "Envelope"], ["lfo", "LFO"], ["audio-rate", "Audio-rate"], ["synth-op", "Synth-op"], ["random", "Random"]];

// ---------- Synths tab ----------
export function renderSynthsTab(state, refresh) {
  const cards = state.synths.map(s => {
    const modCount = state.routings.filter(r => r.targetSynthId === s.id && !r.bypass).length;
    return h("div", { class: "card" }, [
      h("div", { class: "card-head" }, [
        h("input", {
          type: "text", value: s.name, "aria-label": `Synth ${s.name} name`,
          class: "title-input",
          oninput: (e) => { s.name = e.target.value; }
        }),
        h("span", { class: "badge", "aria-label": `${modCount} active modulations` }, `${modCount} mod`),
        iconButton("×", `Delete synth ${s.name}`, () => {
          state.synths = state.synths.filter(x => x.id !== s.id);
          cascadeAfterSynthDelete(state, s.id);
          refresh();
        }, "danger")
      ]),
      selectRow("Waveform", s.waveform, WAVEFORMS, v => { s.waveform = v; refresh(); }),
      selectRow("Filter type", s.filterType, FILTERS, v => { s.filterType = v; refresh(); }),
      rangeRow("Amp", s.amp, 0, 1, 0.01, v => { s.amp = v; }),
      rangeRow("Filter Freq", s.filterFreq, 20, 20000, 10, v => { s.filterFreq = v; }, { format: v => `${v|0} Hz` }),
      rangeRow("Filter Q", s.filterQ, 0.1, 30, 0.1, v => { s.filterQ = v; }),
      rangeRow("Phase", s.phase, 0, Math.PI * 2, 0.01, v => { s.phase = v; }),
      switchRow("Resonance boost", s.resonance, v => { s.resonance = v; refresh(); }),
      s.resonance ? rangeRow("Resonance amount", s.resonanceAmt, 0, 1, 0.01, v => { s.resonanceAmt = v; }) : null
    ]);
  });

  return h("section", { role: "tabpanel", "aria-label": "Synths", class: "tab-panel" }, [
    h("div", { class: "tab-head" }, [
      h("h2", {}, "Synths"),
      h("button", {
        type: "button", class: "primary",
        onclick: () => { state.synths.push(makeSynth({ name: `Synth ${state.synths.length + 1}` })); refresh(); }
      }, "+ Add synth")
    ]),
    h("div", { class: "card-grid" }, cards)
  ]);
}

// ---------- Matrix tab ----------
export function renderMatrixTab(state, refresh) {
  const sourceList = h("ul", { class: "src-list", role: "list" }, state.modSources.map(src => {
    return h("li", {}, [
      h("div", { class: "src-item" }, [
        h("span", { class: "tag" }, src.type),
        h("input", {
          type: "text", value: src.name, "aria-label": `Mod source ${src.name} name`,
          oninput: (e) => { src.name = e.target.value; }
        }),
        iconButton("×", `Delete mod source ${src.name}`, () => {
          state.modSources = state.modSources.filter(s => s.id !== src.id);
          cascadeAfterModSourceDelete(state, src.id);
          refresh();
        }, "danger")
      ]),
      sourceEditor(src, state, refresh)
    ]);
  }));

  const addSourceControls = h("div", { class: "add-source" }, MOD_TYPES.map(([type, label]) =>
    h("button", {
      type: "button",
      onclick: () => { state.modSources.push(makeModSource(type, { name: label })); refresh(); }
    }, `+ ${label}`)
  ));

  const rows = state.routings.map((r, idx) => routingRow(r, idx, state, refresh));

  const table = h("div", { class: "matrix-table", role: "table", "aria-label": "Routing matrix" }, [
    h("div", { class: "matrix-row head", role: "row" }, [
      h("span", { role: "columnheader" }, "#"),
      h("span", { role: "columnheader" }, "Source"),
      h("span", { role: "columnheader" }, "Synth"),
      h("span", { role: "columnheader" }, "Param"),
      h("span", { role: "columnheader" }, "Depth"),
      h("span", { role: "columnheader" }, "Curve"),
      h("span", { role: "columnheader" }, "Actions")
    ]),
    ...rows,
    h("div", { class: "matrix-row foot" }, [
      h("button", {
        type: "button", class: "primary",
        onclick: () => {
          const src = state.modSources[0];
          const syn = state.synths[0];
          state.routings.push(makeRouting({ sourceId: src?.id || "", targetSynthId: syn?.id || "" }));
          refresh();
        }
      }, "+ Add routing")
    ])
  ]);

  return h("section", { role: "tabpanel", "aria-label": "Modulation matrix", class: "tab-panel matrix" }, [
    h("h2", {}, "Modulation matrix"),
    h("div", { class: "matrix-body" }, [
      h("div", { class: "matrix-left" }, [
        h("h3", {}, "Mod sources"),
        addSourceControls,
        sourceList
      ]),
      h("div", { class: "matrix-right" }, [
        h("h3", {}, "Routings"),
        table
      ])
    ])
  ]);
}

function sourceEditor(src, state, refresh) {
  switch (src.type) {
    case "envelope":
      return h("div", { class: "src-edit" }, [
        rangeRow("Attack (frac)",  src.attack,  0.001, 1, 0.001, v => { src.attack = v; }),
        rangeRow("Decay (frac)",   src.decay,   0.001, 1, 0.001, v => { src.decay = v; }),
        rangeRow("Sustain",        src.sustain, 0, 1, 0.01,  v => { src.sustain = v; }),
        rangeRow("Release (frac)", src.release, 0.001, 1, 0.001, v => { src.release = v; })
      ]);
    case "lfo":
      return h("div", { class: "src-edit" }, [
        rangeRow("Rate (Hz)", src.rate, 0.1, 30, 0.1, v => { src.rate = v; }),
        selectRow("Waveform", src.lfoWaveform, WAVEFORMS, v => { src.lfoWaveform = v; refresh(); })
      ]);
    case "audio-rate":
      return h("div", { class: "src-edit" }, [
        selectRow("Waveform", src.arWaveform, WAVEFORMS, v => { src.arWaveform = v; refresh(); }),
        switchRow("Match carrier", src.freqMatch, v => { src.freqMatch = v; refresh(); }),
        src.freqMatch
          ? rangeRow("Ratio", src.arRatio ?? 2, 0.1, 16, 0.1, v => { src.arRatio = v; })
          : rangeRow("Freq (Hz)", src.arFreq ?? 200, 20, 4000, 1, v => { src.arFreq = v; })
      ]);
    case "synth-op": {
      const opts = [["", "— none —"], ...state.synths.map(s => [s.id, s.name])];
      const warn = !src.synthId ? h("div", { class: "warn", role: "alert" }, "! No operator synth selected") : null;
      return h("div", { class: "src-edit" }, [
        selectRow("Operator", src.synthId, opts, v => { src.synthId = v; refresh(); }),
        switchRow("Match carrier", src.freqMatch, v => { src.freqMatch = v; refresh(); }),
        src.freqMatch
          ? rangeRow("Ratio", src.arRatio ?? 2, 0.1, 16, 0.1, v => { src.arRatio = v; })
          : rangeRow("Freq (Hz)", src.arFreq ?? 200, 20, 4000, 1, v => { src.arFreq = v; }),
        warn
      ]);
    }
    case "random":
      return h("div", { class: "src-edit" }, [
        rangeRow("Rate (Hz)", src.rate, 0.1, 50, 0.1, v => { src.rate = v; })
      ]);
  }
  return h("div", {}, "");
}

function routingRow(r, idx, state, refresh) {
  const src = state.modSources.find(s => s.id === r.sourceId);
  const syn = state.synths.find(s => s.id === r.targetSynthId);
  const invalid = !src || !syn;
  const warn = src && src.type === "synth-op" && !src.synthId;

  const classes = ["matrix-row"];
  if (invalid) classes.push("invalid");
  else if (warn) classes.push("warn");
  if (r.bypass) classes.push("bypassed");

  const sourceOpts = [["", "— pick —"], ...state.modSources.map(s => [s.id, `${s.name} (${s.type})`])];
  const synthOpts  = [["", "— pick —"], ...state.synths.map(s => [s.id, s.name])];

  return h("div", { class: classes.join(" "), role: "row" }, [
    h("span", { role: "cell" }, String(idx + 1)),
    h("select", {
      role: "cell", "aria-label": "Source",
      onchange: (e) => { r.sourceId = e.target.value; refresh(); }
    }, sourceOpts.map(([v, t]) => {
      const o = h("option", { value: v }, t);
      if (v === r.sourceId) o.selected = true;
      return o;
    })),
    h("select", {
      role: "cell", "aria-label": "Target synth",
      onchange: (e) => { r.targetSynthId = e.target.value; refresh(); }
    }, synthOpts.map(([v, t]) => {
      const o = h("option", { value: v }, t);
      if (v === r.targetSynthId) o.selected = true;
      return o;
    })),
    h("select", {
      role: "cell", "aria-label": "Target param",
      onchange: (e) => { r.targetParam = e.target.value; refresh(); }
    }, PARAMS.map(([v, t]) => {
      const o = h("option", { value: v }, t);
      if (v === r.targetParam) o.selected = true;
      return o;
    })),
    h("input", {
      role: "cell",
      type: "range", min: -1, max: 1, step: 0.01, value: r.depth,
      "aria-label": "Depth",
      oninput: (e) => { r.depth = parseFloat(e.target.value); e.target.nextElementSibling && (e.target.nextElementSibling.textContent = r.depth.toFixed(2)); }
    }),
    h("span", { class: "range-val" }, r.depth.toFixed(2)),
    h("select", {
      role: "cell", "aria-label": "Curve",
      onchange: (e) => { r.curve = e.target.value; refresh(); }
    }, CURVES.map(v => {
      const o = h("option", { value: v }, v);
      if (v === r.curve) o.selected = true;
      return o;
    })),
    h("div", { role: "cell", class: "actions" }, [
      iconButton(r.bypass ? "○" : "●", r.bypass ? "Enable routing" : "Bypass routing",
        () => { r.bypass = !r.bypass; refresh(); }),
      iconButton("⎘", "Duplicate routing", () => {
        state.routings.push({ ...r, id: "r_" + Math.random().toString(36).slice(2, 8) });
        refresh();
      }),
      iconButton("×", "Delete routing", () => {
        state.routings = state.routings.filter(x => x.id !== r.id);
        refresh();
      }, "danger")
    ])
  ]);
}

// ---------- Cycles tab ----------
export function renderCyclesTab(state, refresh) {
  const cards = state.cycles.map(c => {
    let flat = [];
    try { flat = flattenPattern(parsePattern(c.patternStr)); } catch { flat = []; }
    const pills = flat.map(ev => {
      const e = ev.event;
      const dim = ev.durFrac * 8 < 0.7 ? " dim" : "";
      const dur = `${(ev.durFrac * 100).toFixed(1)}% of cycle`;
      if (e.kind === "rest")
        return h("span", { class: "pill rest" + dim, title: dur, "aria-label": `Rest, ${dur}` }, "~");
      if (e.kind === "chord")
        return h("span", { class: "pill chord" + dim, title: dur, "aria-label": `Chord, ${dur}` },
          e.notes.map(midiName).join("·"));
      return h("span", { class: "pill note" + dim, title: dur, "aria-label": `Note ${midiName(e.midi)}, ${dur}` }, midiName(e.midi));
    });

    return h("div", { class: "card" }, [
      h("div", { class: "card-head" }, [
        h("input", {
          type: "text", value: c.name, "aria-label": "Cycle name",
          class: "title-input",
          oninput: (e) => { c.name = e.target.value; }
        }),
        iconButton("×", `Delete cycle ${c.name}`, () => {
          state.cycles = state.cycles.filter(x => x.id !== c.id);
          cascadeAfterCycleDelete(state, c.id);
          refresh();
        }, "danger")
      ]),
      selectRow("Synth", c.synthId, state.synths.map(s => [s.id, s.name]), v => { c.synthId = v; refresh(); }),
      textRow("Pattern", c.patternStr, v => {
        c.patternStr = v;
        c.pattern = parsePattern(v);
        refresh();
      }, { placeholder: "e.g. 60 62 [64 67] 72,67,64 ~" }),
      h("div", { class: "pills", "aria-label": "Pattern preview" }, pills)
    ]);
  });

  return h("section", { role: "tabpanel", "aria-label": "Cycles", class: "tab-panel" }, [
    h("div", { class: "tab-head" }, [
      h("h2", {}, "Cycles"),
      h("button", {
        type: "button", class: "primary",
        onclick: () => {
          const syn = state.synths[0];
          state.cycles.push(makeCycle(syn?.id || "", { name: `Cycle ${state.cycles.length + 1}` }));
          refresh();
        }
      }, "+ Add cycle")
    ]),
    h("div", { class: "card-grid" }, cards)
  ]);
}

// ---------- Schedule tab ----------
export function renderScheduleTab(state, refresh) {
  const items = state.schedule.map((e, i) => {
    const cyc = state.cycles.find(c => c.id === e.cycleId);
    return h("li", { class: "sched-item" }, [
      h("span", { class: "idx" }, String(i + 1)),
      selectRow("Cycle", e.cycleId, state.cycles.map(c => [c.id, c.name]), v => { e.cycleId = v; refresh(); }),
      rangeRow("Repeats", e.repeats, 1, 32, 1, v => { e.repeats = v | 0; }),
      rangeRow("Cycle sec", e.cycleDuration, 0.1, 16, 0.1, v => { e.cycleDuration = v; }),
      h("div", { class: "actions" }, [
        iconButton("↑", "Move up", () => {
          if (i === 0) return;
          [state.schedule[i-1], state.schedule[i]] = [state.schedule[i], state.schedule[i-1]];
          refresh();
        }),
        iconButton("↓", "Move down", () => {
          if (i === state.schedule.length - 1) return;
          [state.schedule[i+1], state.schedule[i]] = [state.schedule[i], state.schedule[i+1]];
          refresh();
        }),
        iconButton("×", "Delete schedule entry", () => {
          state.schedule = state.schedule.filter(x => x.id !== e.id);
          refresh();
        }, "danger")
      ])
    ]);
  });

  return h("section", { role: "tabpanel", "aria-label": "Schedule", class: "tab-panel" }, [
    h("div", { class: "tab-head" }, [
      h("h2", {}, "Schedule"),
      h("button", {
        type: "button", class: "primary",
        onclick: () => {
          const cyc = state.cycles[0];
          state.schedule.push(makeScheduleEntry(cyc?.id || ""));
          refresh();
        }
      }, "+ Add entry")
    ]),
    h("ol", { class: "sched-list", role: "list" }, items)
  ]);
}

// ---------- Post FX tab ----------
export function renderPostFxTab(state, refresh) {
  const fx = state.postFx;
  const block = (title, enabledKey, body) => h("section", { class: "fx-block" + (fx[enabledKey] ? "" : " off") }, [
    h("div", { class: "fx-head" }, [
      h("h3", {}, title),
      switchRow("Enabled", fx[enabledKey], v => { fx[enabledKey] = v; refresh(); }, { ariaLabel: `${title} enabled` })
    ]),
    fx[enabledKey] ? body : null
  ]);

  return h("section", { role: "tabpanel", "aria-label": "Post FX", class: "tab-panel postfx" }, [
    h("h2", {}, "Post FX chain"),
    block("Post filter", "postFilterEnabled", h("div", {}, [
      selectRow("Type", fx.postFilterType, FILTERS, v => { fx.postFilterType = v; refresh(); }),
      rangeRow("Freq", fx.postFilterFreq, 20, 20000, 10, v => { fx.postFilterFreq = v; }, { format: v => `${v|0} Hz` }),
      rangeRow("Q", fx.postFilterQ, 0.1, 30, 0.1, v => { fx.postFilterQ = v; })
    ])),
    block("Delay", "delayEnabled", h("div", {}, [
      rangeRow("Time (s)", fx.delayTime, 0.01, 2, 0.01, v => { fx.delayTime = v; }),
      rangeRow("Feedback", fx.delayFeedback, 0, 0.92, 0.01, v => { fx.delayFeedback = v; }),
      rangeRow("Mix", fx.delayMix, 0, 1, 0.01, v => { fx.delayMix = v; })
    ])),
    block("Multi-tap echo", "echoEnabled", h("div", {}, [
      rangeRow("Time (s)", fx.echoTime, 0.01, 2, 0.01, v => { fx.echoTime = v; }),
      rangeRow("Mix", fx.echoMix, 0, 1, 0.01, v => { fx.echoMix = v; })
    ])),
    block("Multi-band compressor", "mbcEnabled", h("div", {}, [
      h("h4", {}, "Low band"),
      rangeRow("Threshold", fx.mbcLoThreshold, -60, 0, 1, v => { fx.mbcLoThreshold = v; }),
      rangeRow("Ratio", fx.mbcLoRatio, 1, 20, 0.1, v => { fx.mbcLoRatio = v; }),
      rangeRow("Makeup dB", fx.mbcLoGain, -12, 12, 0.1, v => { fx.mbcLoGain = v; }),
      h("h4", {}, "Mid band"),
      rangeRow("Threshold", fx.mbcMidThreshold, -60, 0, 1, v => { fx.mbcMidThreshold = v; }),
      rangeRow("Ratio", fx.mbcMidRatio, 1, 20, 0.1, v => { fx.mbcMidRatio = v; }),
      rangeRow("Makeup dB", fx.mbcMidGain, -12, 12, 0.1, v => { fx.mbcMidGain = v; }),
      h("h4", {}, "High band"),
      rangeRow("Threshold", fx.mbcHiThreshold, -60, 0, 1, v => { fx.mbcHiThreshold = v; }),
      rangeRow("Ratio", fx.mbcHiRatio, 1, 20, 0.1, v => { fx.mbcHiRatio = v; }),
      rangeRow("Makeup dB", fx.mbcHiGain, -12, 12, 0.1, v => { fx.mbcHiGain = v; })
    ])),
    block("Saturation 1", "sat1Enabled", h("div", {}, [
      selectRow("Type", fx.sat1Type, ["soft", "hard"], v => { fx.sat1Type = v; refresh(); }),
      rangeRow("Drive", fx.sat1Drive, 1, 20, 0.1, v => { fx.sat1Drive = v; }),
      rangeRow("Mix", fx.sat1Mix, 0, 1, 0.01, v => { fx.sat1Mix = v; })
    ])),
    block("Saturation 2", "sat2Enabled", h("div", {}, [
      selectRow("Type", fx.sat2Type, ["soft", "hard"], v => { fx.sat2Type = v; refresh(); }),
      rangeRow("Drive", fx.sat2Drive, 1, 20, 0.1, v => { fx.sat2Drive = v; }),
      rangeRow("Mix", fx.sat2Mix, 0, 1, 0.01, v => { fx.sat2Mix = v; })
    ])),
    block("Reverb", "reverbEnabled", h("div", {}, [
      rangeRow("Decay (s)", fx.reverbDecay, 0.1, 8, 0.1, v => { fx.reverbDecay = v; }),
      rangeRow("Size", fx.reverbSize, 0, 1, 0.01, v => { fx.reverbSize = v; }),
      rangeRow("Mix", fx.reverbMix, 0, 1, 0.01, v => { fx.reverbMix = v; })
    ]))
  ]);
}
