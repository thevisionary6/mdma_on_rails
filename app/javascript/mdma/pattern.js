// Pattern language parser: tokenize + recursive-descent into a tree of Step nodes.

export function tokenize(str) {
  const tokens = [];
  let i = 0;
  while (i < str.length) {
    const ch = str[i];
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") { i++; continue; }
    if (ch === "[" || ch === "]" || ch === ",") { tokens.push(ch); i++; continue; }
    // atom: read until whitespace, bracket, or comma
    let j = i;
    while (j < str.length && ![" ", "\t", "\n", "\r", "[", "]", ","].includes(str[j])) j++;
    tokens.push(str.slice(i, j));
    i = j;
  }
  return tokens;
}

function atomToStep(atom) {
  if (atom === "~" || atom === "-" || atom === "r" || atom === "R") return { kind: "rest" };
  const n = Number(atom);
  if (!Number.isFinite(n)) return { kind: "rest" };
  return { kind: "note", midi: n };
}

export function parsePattern(str) {
  const tokens = tokenize(str || "");
  let pos = 0;

  function parseSeq(insideBracket) {
    const steps = [];
    while (pos < tokens.length) {
      const t = tokens[pos];
      if (t === "]") {
        if (insideBracket) { pos++; return steps; }
        break;
      }
      if (t === "[") {
        pos++;
        const inner = parseSeq(true);
        steps.push({ kind: "group", steps: inner });
        continue;
      }
      if (t === ",") { pos++; continue; } // stray comma tolerated
      // atom — possibly a chord (atom , atom , atom)
      const first = atomToStep(t);
      pos++;
      const members = [first];
      while (tokens[pos] === ",") {
        pos++;
        const nxt = tokens[pos];
        if (nxt === undefined || nxt === "[" || nxt === "]") break;
        members.push(atomToStep(nxt));
        pos++;
      }
      if (members.length === 1) {
        steps.push(first);
      } else {
        const notes = members.filter(m => m.kind === "note").map(m => m.midi);
        if (notes.length === 0) steps.push({ kind: "rest" });
        else steps.push({ kind: "chord", notes });
      }
    }
    return steps;
  }

  return parseSeq(false);
}

// Flatten a parsed tree to [{ event, startFrac, durFrac }] with fractions in [0, 1].
export function flattenPattern(steps, start = 0, span = 1) {
  const out = [];
  if (!steps || steps.length === 0) return out;
  const stepSpan = span / steps.length;
  steps.forEach((s, i) => {
    const st = start + i * stepSpan;
    if (s.kind === "group") {
      out.push(...flattenPattern(s.steps, st, stepSpan));
    } else {
      out.push({ event: s, startFrac: st, durFrac: stepSpan });
    }
  });
  return out;
}
