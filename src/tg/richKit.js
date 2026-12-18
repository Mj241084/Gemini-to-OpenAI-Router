import { cb, clip } from "./kit.js";

export const RICH_RTL = true;
export const RICH_LIMIT = 32768;

class Raw {
  constructor(v) {
    this.v = v;
  }
  toString() {
    return this.v;
  }
}

export const raw = (v) => new Raw(String(v ?? ""));
export const escR = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const part = (x) => (x instanceof Raw ? x.v : Array.isArray(x) ? x.map(part).join("") : escR(x));

// tagged template: interpolationها escape می‌شن مگر Raw باشن
export const H = (strings, ...vals) =>
  raw(strings.reduce((out, s, i) => out + s + (i < vals.length ? part(vals[i]) : ""), ""));
export const cat = (...xs) => raw(xs.map(part).join(""));
export const nl2br = (s) => raw(String(s ?? "").split("\n").map(escR).join("<br>"));

export const b = (x) => H`<b>${x}</b>`;
export const code = (x) => H`<code>${x}</code>`;
export const mark = (x) => H`<mark>${x}</mark>`;
export const h2 = (x) => H`<h2>${x}</h2>`;
export const h3 = (x) => H`<h3>${x}</h3>`;
export const h4 = (x) => H`<h4>${x}</h4>`;
export const p = (...xs) => H`<p>${cat(...xs)}</p>`;
export const footer = (x) => H`<footer>${x}</footer>`;
export const ul = (items) => H`<ul>${items.map((x) => H`<li>${x}</li>`)}</ul>`;
export const quote = (x, { expandable = false } = {}) =>
  raw(`<blockquote${expandable ? " expandable" : ""}>${part(x)}</blockquote>`);
export const details = (summary, body, { open = false } = {}) =>
  raw(`<details${open ? " open" : ""}><summary>${part(summary)}</summary>${part(body)}</details>`);

export function table({ head, rows, align = [], bordered = false, striped = false, compact = true, caption }) {
  const cols = Math.max(head?.length || 0, ...rows.map((r) => r.length));
  if (cols > 20) throw new Error("table: max 20 columns");
  const attr = `${bordered ? " bordered" : ""}${striped ? " striped" : ""}${compact ? " compact" : ""}`;
  const cell = (tag, v, j) => `<${tag}${align[j] ? ` align="${align[j]}"` : ""}>${part(v)}</${tag}>`;
  const headHtml = head ? `<tr>${head.map((v, j) => cell("th", v, j)).join("")}</tr>` : "";
  const body = rows.map((r) => `<tr>${r.map((v, j) => cell("td", v, j)).join("")}</tr>`).join("");
  return raw(`<table${attr}>${caption ? `<caption>${part(caption)}</caption>` : ""}${headHtml}${body}</table>`);
}

const STYLES = new Set(["primary", "success", "danger", "link"]);
// data: رشته یا آرایه‌ی پارت‌ها (با ":" join می‌شه). سقف ۶۴ بایت در cb() چک می‌شه.
export function btnR(label, data, { style, disabled = false } = {}) {
  const text = escR(clip(label, 32));
  const st = style && STYLES.has(style) ? ` style="${style}"` : "";
  if (disabled) return raw(`<tg-button type="disabled"${st}>${text}</tg-button>`);
  const d = Array.isArray(data) ? cb(...data) : cb(String(data));
  return raw(`<tg-button type="callback_data" data="${escR(d)}"${st}>${text}</tg-button>`);
}

// null/false فیلتر می‌شن؛ ردیف خالی "" برمی‌گردونه؛ بیش از ۸ دکمه خطاست.
export function row(buttons, align = "center") {
  const list = buttons.filter(Boolean);
  if (!list.length) return raw("");
  if (list.length > 8) throw new Error("tg-button-row: max 8 buttons");
  return raw(`<tg-button-row align="${align}">${list.map(part).join("")}</tg-button-row>`);
}

export function richView(...blocks) {
  const html = blocks.map(part).join("");
  if ([...html].length > RICH_LIMIT) throw new Error(`rich html exceeds ${RICH_LIMIT} chars`);
  return { rich: { html, is_rtl: RICH_RTL, skip_entity_detection: true } };
}
