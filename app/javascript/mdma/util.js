let _id = 0;
export function uid() { return "m" + (++_id); }

export function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export function midiName(midi) {
  const rounded = Math.round(midi);
  const oct = Math.floor(rounded / 12) - 1;
  return NOTE_NAMES[((rounded % 12) + 12) % 12] + oct;
}

export function applyCurve(curve, v) {
  switch (curve) {
    case "exp":     return v * v;
    case "log":     return Math.sqrt(Math.max(0, v));
    case "s-curve": return 0.5 - Math.cos(v * Math.PI) / 2;
    case "linear":
    default:        return v;
  }
}
