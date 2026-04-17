// Small DOM helper. Not a virtual DOM — the app re-renders entire tab panels on state change,
// which is simple and good enough for this scope. Interactive elements keep focus by id.
export function h(tag, attrs = {}, children = []) {
  const el = document.createElement(tag);
  for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") el.setAttribute("style", v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "checked") { el.checked = !!v; }
    else if (k === "value") { el.value = v; }
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  const arr = Array.isArray(children) ? children : [children];
  for (const c of arr) {
    if (c == null || c === false) continue;
    if (typeof c === "string" || typeof c === "number") el.appendChild(document.createTextNode(String(c)));
    else el.appendChild(c);
  }
  return el;
}

// Labeled range input — always uses a <label> for screen readers.
export function rangeRow(label, value, min, max, step, onChange, { ariaLabel, format } = {}) {
  const id = "r_" + Math.random().toString(36).slice(2, 8);
  const disp = h("span", { class: "range-val" }, format ? format(value) : String(value));
  const input = h("input", {
    type: "range", id, min, max, step, value,
    "aria-label": ariaLabel || label,
    oninput: (e) => {
      const v = parseFloat(e.target.value);
      disp.textContent = format ? format(v) : String(v);
      onChange(v);
    }
  });
  return h("div", { class: "row" }, [
    h("label", { for: id, class: "row-label" }, label),
    input,
    disp
  ]);
}

export function selectRow(label, value, options, onChange, { ariaLabel } = {}) {
  const id = "s_" + Math.random().toString(36).slice(2, 8);
  const sel = h("select", {
    id, "aria-label": ariaLabel || label,
    onchange: (e) => onChange(e.target.value)
  }, options.map(o => {
    const [val, txt] = Array.isArray(o) ? o : [o, o];
    const op = h("option", { value: val }, txt);
    if (val === value) op.selected = true;
    return op;
  }));
  return h("div", { class: "row" }, [
    h("label", { for: id, class: "row-label" }, label),
    sel
  ]);
}

export function textRow(label, value, onChange, { ariaLabel, placeholder } = {}) {
  const id = "t_" + Math.random().toString(36).slice(2, 8);
  const input = h("input", {
    type: "text", id, value, placeholder: placeholder || "",
    "aria-label": ariaLabel || label,
    oninput: (e) => onChange(e.target.value)
  });
  return h("div", { class: "row" }, [
    h("label", { for: id, class: "row-label" }, label),
    input
  ]);
}

export function switchRow(label, checked, onChange, { ariaLabel } = {}) {
  const sw = h("button", {
    type: "button",
    role: "switch",
    "aria-checked": String(!!checked),
    "aria-label": ariaLabel || label,
    class: "switch" + (checked ? " on" : ""),
    onclick: () => onChange(!checked),
    onkeydown: (e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); onChange(!checked); } }
  }, checked ? "on" : "off");
  return h("div", { class: "row" }, [
    h("span", { class: "row-label" }, label),
    sw
  ]);
}

export function iconButton(symbol, label, onClick, extraClass = "") {
  return h("button", {
    type: "button",
    class: "icon-btn " + extraClass,
    "aria-label": label,
    title: label,
    onclick: onClick
  }, symbol);
}
