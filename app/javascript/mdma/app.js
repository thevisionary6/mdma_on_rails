import { Engine } from "mdma/engine";
import { h } from "mdma/ui";
import { defaultState } from "mdma/state";
import { renderWav, triggerDownload } from "mdma/wav";
import {
  renderSynthsTab, renderMatrixTab, renderCyclesTab,
  renderScheduleTab, renderPostFxTab
} from "mdma/views";

const TABS = [
  ["synths",   "Synths",   renderSynthsTab],
  ["matrix",   "Matrix",   renderMatrixTab],
  ["cycles",   "Cycles",   renderCyclesTab],
  ["schedule", "Schedule", renderScheduleTab],
  ["postfx",   "Post FX",  renderPostFxTab],
];

export class App {
  constructor(root) {
    this.root = root;
    this.state = defaultState();
    this.engine = new Engine();
    this.playing = false;
    this.rendering = false;
    this.renderProgress = 0;
    this.render();

    window.addEventListener("beforeunload", () => this.engine.stop());
  }

  refresh = () => this.render();

  setTab = (key) => {
    this.state.activeTab = key;
    this.render();
  };

  play = async () => {
    if (this.rendering) return;
    try {
      await this.engine.play(this.state);
      this.playing = true;
      this.render();
    } catch (err) {
      console.error(err);
      this.playing = false;
      this.render();
      alert("Audio init failed: " + err.message);
    }
  };

  stop = () => {
    this.engine.stop();
    this.playing = false;
    this.render();
  };

  renderWav = async () => {
    if (this.playing) return;
    this.rendering = true;
    this.renderProgress = 0;
    this.render();
    try {
      const blob = await renderWav(this.state, this.state.masterVol, (p) => {
        this.renderProgress = p;
        this.render();
      });
      triggerDownload(blob);
    } catch (err) {
      console.error(err);
      alert("Render failed: " + err.message);
    } finally {
      this.rendering = false;
      this.render();
    }
  };

  render() {
    const s = this.state;
    const tabDef = TABS.find(t => t[0] === s.activeTab) || TABS[0];
    const panel = tabDef[2](s, this.refresh);

    const tabCounts = {
      synths: s.synths.length,
      matrix: s.routings.length,
      cycles: s.cycles.length,
      schedule: s.schedule.length,
      postfx: Object.keys(s.postFx).filter(k => k.endsWith("Enabled") && s.postFx[k]).length,
    };

    const tablist = h("div", { role: "tablist", "aria-label": "Main sections", class: "tablist" },
      TABS.map(([key, label]) =>
        h("button", {
          type: "button",
          role: "tab",
          "aria-selected": String(s.activeTab === key),
          "aria-controls": `panel-${key}`,
          id: `tab-${key}`,
          class: "tab" + (s.activeTab === key ? " active" : ""),
          onclick: () => this.setTab(key)
        }, [label, " ", h("span", { class: "badge" }, String(tabCounts[key] || 0))])
      )
    );

    const header = h("header", { class: "app-header" }, [
      h("div", { class: "brand" }, [
        h("strong", {}, "MDMA"),
        h("span", { class: "subtitle" }, "Modular Digital Music Architecture")
      ]),
      h("div", { class: "transport" }, [
        h("button", {
          type: "button", class: "primary", disabled: this.rendering,
          "aria-label": this.playing ? "Stop playback" : "Play schedule",
          onclick: () => this.playing ? this.stop() : this.play()
        }, this.playing ? "■ Stop" : "▶ Play"),
        h("button", {
          type: "button", disabled: this.playing || this.rendering,
          "aria-label": "Render to WAV file",
          onclick: this.renderWav
        }, this.rendering ? `⧗ ${Math.round(this.renderProgress)}%` : "⬇ Render WAV"),
        h("label", { class: "master" }, [
          h("span", {}, "Master"),
          h("input", {
            type: "range", min: 0, max: 1, step: 0.01, value: s.masterVol,
            "aria-label": "Master volume",
            oninput: (e) => {
              s.masterVol = parseFloat(e.target.value);
              this.engine.setMasterVol(s.masterVol);
            }
          })
        ])
      ])
    ]);

    const panelWrap = h("div", { id: `panel-${s.activeTab}`, "aria-labelledby": `tab-${s.activeTab}` }, panel);

    const app = h("main", { class: "app" }, [header, tablist, panelWrap]);

    this.root.replaceChildren(app);
  }
}
