export async function tg(env, method, payload = {}) {
  const resp = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
  });
  return resp.json().catch(() => ({ ok: false, description: `HTTP ${resp.status}` }));
}

export const sendMessage = (env, chatId, v) =>
  tg(env, "sendMessage", { chat_id: chatId, text: v.text, parse_mode: "HTML",
    disable_web_page_preview: true, reply_markup: v.reply_markup });

export async function editMessage(env, chatId, messageId, v) {
  const r = await tg(env, "editMessageText", { chat_id: chatId, message_id: messageId, text: v.text,
    parse_mode: "HTML", disable_web_page_preview: true, reply_markup: v.reply_markup });
  if (r.ok) return r;
  if (/message is not modified/i.test(r.description || "")) return { ok: true, unchanged: true };
  if (/message to edit not found|message can't be edited/i.test(r.description || "")) return sendMessage(env, chatId, v);
  return r;
}

export const answerCb = (env, id, text, alert = false) =>
  tg(env, "answerCallbackQuery", { callback_query_id: id, ...(text ? { text: String(text).slice(0, 200) } : {}), show_alert: alert });

export const deleteMessage = (env, chatId, messageId) => tg(env, "deleteMessage", { chat_id: chatId, message_id: messageId });

// pref در DO؛ پیش‌فرض: Rich روشن
export const isRichOn = async (stub) => (await stub.tgGetPref("rich", "1")) === "1";

// v = {text?, reply_markup?, rich?}
export async function sendView(env, chatId, v, { rich = true } = {}) {
  if (rich && v.rich) {
    const r = await tg(env, "sendRichMessage", { chat_id: chatId, rich_message: v.rich });
    if (r.ok || !v.text) return r; // اگه نسخه‌ی کلاسیک هم داریم، روی خطا fallback می‌کنیم
  }
  return sendMessage(env, chatId, v);
}

// همیشه { ok, message_id } برمی‌گردونه (message_id ممکنه عوض شده باشه!)
export async function editView(env, chatId, messageId, v, { rich = true } = {}) {
  const useRich = rich && v.rich;
  const payload = useRich
    ? { chat_id: chatId, message_id: messageId, rich_message: v.rich }
    : {
        chat_id: chatId,
        message_id: messageId,
        text: v.text,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        reply_markup: v.reply_markup,
      };
  const r = await tg(env, "editMessageText", payload);
  if (r.ok) return { ok: true, message_id: messageId };
  if (/message is not modified/i.test(r.description || "")) {
    return { ok: true, message_id: messageId, unchanged: true };
  }
  // هر خطای دیگه (پیام حذف شده، تبدیل Rich↔کلاسیک رد شده، ...) → پیام جدید
  const sent = await sendView(env, chatId, v, { rich });
  return { ok: !!sent?.ok, message_id: sent?.result?.message_id ?? messageId, resent: true };
}
