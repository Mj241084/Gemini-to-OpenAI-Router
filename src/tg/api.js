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
