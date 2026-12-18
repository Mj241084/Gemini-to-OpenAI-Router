// src/tg/kit.js  — فقط توابع خالص، بدون I/O
export const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const clip = (s, n) => { const a = [...String(s ?? "")]; return a.length > n ? a.slice(0, n - 1).join("") + "…" : a.join(""); };

export const bar = (used, limit, width = 8) => {
  if (!limit) return "▱".repeat(width);
  const filled = Math.round(Math.min(1, used / limit) * width);
  return "▰".repeat(filled) + "▱".repeat(width - filled);
};
export const heat = (used, limit) => { const r = limit ? used / limit : 0; return r >= 0.9 ? "🔴" : r >= 0.6 ? "🟡" : "🟢"; };
export const fmtDur = (sec) => {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  return h ? `${h}h ${m}m` : m ? `${m}m` : `${sec}s`;
};

// callback_data: حداکثر ۶۴ بایت. فقط idهای عددی در آن بذار، نه اسم مدل.
export const cb = (...parts) => {
  const s = parts.join(":");
  if (new TextEncoder().encode(s).length > 64) throw new Error(`callback_data > 64 bytes: ${s}`);
  return s;
};
export const btn = (text, ...data) => ({ text: clip(text, 40), callback_data: cb(...data) });
export const kb = (...rows) => ({ inline_keyboard: rows.filter((r) => r && r.length) });
export const navRow = (back = "h") => [btn("◀️ برگشت", back), btn("🏠 منو", "h")];

// سقف ۴۰۹۶ کاراکتر تلگرام. ویوها نباید تگ چندخطی داشته باشن تا برش روی مرز خط امن باشه.
export const fitText = (t, max = 3900) => {
  if (t.length <= max) return t;
  const cut = t.lastIndexOf("\n", max);
  return t.slice(0, cut > 0 ? cut : max) + "\n…";
};
export const view = (text, reply_markup) => ({ text: fitText(text), reply_markup });

export const KIND_ICON = { chat: "💬", tts: "🔊", embedding: "🧮" };
export const MODE_LABEL = { auto: "🤖 Auto", fast: "⚡ Fast", stable: "🛡 Stable" };
