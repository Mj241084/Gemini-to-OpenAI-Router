import { esc, clip, fitText } from "./kit.js";
import { sendMessage } from "./api.js";

// بدنه‌ی خطای Google/OpenAI اغلب JSON است؛ message رو بیرون بکش
export function prettyUpstreamError(text) {
  try {
    const j = JSON.parse(text);
    const m = j?.error?.message || j?.message;
    if (m) return String(m);
  } catch {}
  return String(text ?? "");
}

export function buildAlert({ level = "error", title, fields = [], detail, actions = [] }) {
  const icon = { error: "🚨", warn: "⚠️", info: "ℹ️", ok: "✅" }[level] || "🚨";
  const time = new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Tehran" });
  const all = [...fields, ["زمان", time]];
  const lines = [`${icon} <b>${esc(title)}</b>`];
  all.forEach(([k, v], i) => lines.push(`${i === all.length - 1 ? "└" : "├"} ${esc(k)}: <code>${esc(v)}</code>`));
  if (detail) lines.push(`<blockquote expandable>${esc(clip(prettyUpstreamError(detail), 700))}</blockquote>`);
  // دکمه‌ها همیشه با "@" → نتیجه به‌صورت پیام جدید، خودِ هشدار دست‌نخورده می‌مونه
  const rows = actions.map((r) => r.map(([label, data]) => ({ text: label, callback_data: "@" + data })));
  return { text: fitText(lines.join("\n")), reply_markup: rows.length ? { inline_keyboard: rows } : undefined };
}

export async function sendOwnerAlert(env, specOrString) {
  if (!env?.TELEGRAM_BOT_TOKEN || !env?.TELEGRAM_OWNER_CHAT_ID) return;
  try {
    const v =
      typeof specOrString === "string"
        ? { text: fitText(specOrString) }
        : specOrString && typeof specOrString === "object" && "text" in specOrString
        ? specOrString
        : buildAlert(specOrString || {});
    await sendMessage(env, env.TELEGRAM_OWNER_CHAT_ID, v);
  } catch {
    // best effort only - alerting must never break the main request path
  }
}
