import { esc, clip, fitText } from "./kit.js";
import { sendView, isRichOn } from "./api.js";
import { richView, h3, table, code, quote, btnR, row, nl2br } from "./richKit.js";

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

  // --- نسخه‌ی کلاسیک (همان کد فعلی، بدون تغییر) ---
  const lines = [`${icon} <b>${esc(title)}</b>`];
  all.forEach(([k, v], i) => lines.push(`${i === all.length - 1 ? "└" : "├"} ${esc(k)}: <code>${esc(v)}</code>`));
  if (detail) lines.push(`<blockquote expandable>${esc(clip(prettyUpstreamError(detail), 700))}</blockquote>`);
  const rows = actions.map((r) => r.map(([label, data]) => ({ text: label, callback_data: "@" + data })));
  const classic = { text: fitText(lines.join("\n")), reply_markup: rows.length ? { inline_keyboard: rows } : undefined };

  // --- نسخه‌ی Rich ---
  const rich = richView(
    h3(`${icon} ${title}`),
    table({ rows: all.map(([k, v]) => [k, code(v)]) }),
    detail ? quote(nl2br(clip(prettyUpstreamError(detail), 700)), { expandable: true }) : "",
    ...actions.map((r) => row(r.map(([label, data]) => btnR(label, "@" + data)))) // "@" = نتیجه به‌صورت پیام جدید
  );
  return { ...classic, ...rich };
}

// stub اختیاری است؛ برای تشخیص حالت Rich/کلاسیک. هرگز throw نمی‌کنه.
export async function sendOwnerAlert(env, specOrString, stub) {
  if (!env?.TELEGRAM_BOT_TOKEN || !env?.TELEGRAM_OWNER_CHAT_ID) return;
  try {
    const rich = stub ? await isRichOn(stub).catch(() => true) : true;
    const v =
      typeof specOrString === "string"
        ? { text: fitText(specOrString) }
        : specOrString && typeof specOrString === "object" && "text" in specOrString
        ? specOrString
        : buildAlert(specOrString || {});
    await sendView(env, env.TELEGRAM_OWNER_CHAT_ID, v, { rich });
  } catch {
    // best effort only - alerting must never break the main request path
  }
}
