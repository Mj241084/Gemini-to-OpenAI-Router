import { handleCallback, syncBotCommands } from "./tg/router.js";
import { sendMessage, editMessage, answerCb } from "./tg/api.js";
import { esc } from "./tg/kit.js";
import { sendOwnerAlert } from "./tg/alerts.js";
import * as V from "./tg/views.js";
import * as W from "./tg/wizard.js";
import * as L from "./tg/legacy.js";

export { sendOwnerAlert };

const HELP_TEXT = `🤖 <b>Gemini Hermes Router — پنل مدیریت</b>

همه‌چیز با <b>/menu</b> و دکمه‌های شیشه‌ای انجام می‌شود (بدون نیاز به تایپ).

<b>دستورات اصلی:</b>
/menu — باز کردن پنل کنترل
/status — وضعیت لحظه‌ای مدل‌ها و کلیدها
/models — مشاهده و مدیریت مدل‌ها
/keys — مشاهده و مدیریت کلیدها
/priority — مرتب‌سازی اولویت مدل‌ها (Auto / Fast / Stable)
/logs [تعداد] [status] — مشاهده‌ی لاگ‌ها
/stats [ساعت] — مشاهده‌ی آمار مصرف و خطاها
/cancel — لغو هر عملیات یا ویزارد در حال انجام
/help — همین راهنما

<b>میان‌برهای متنی سریع (Power-User):</b>
• <code>/setprio &lt;name&gt; &lt;order&gt; [auto|fast|stable]</code>
• <code>/addmodel &lt;name&gt; &lt;order&gt; &lt;rpm&gt; &lt;rpd&gt; [levels|none] [default] [provider=openrouter] [kind=tts|embedding]</code>
• <code>/addkey &lt;api_key&gt; [label] [provider=openrouter]</code>
• <code>/enablemodel &lt;name&gt;</code> · <code>/disablemodel &lt;name&gt;</code>
• <code>/enablekey &lt;id&gt;</code> · <code>/disablekey &lt;id&gt;</code>
• <code>/delmodel &lt;name&gt;</code> · <code>/delkey &lt;id&gt;</code>
• <code>/seed</code> — ثبت مدل‌ها و کلیدهای اولیه پیش‌فرض

🚨 هنگام بروز خطای بازگشتی به Hermes، پیام هشدار ساختاریافته همراه با دکمه‌های اقدام دریافت می‌کنی.`;

export async function handleTelegramWebhook(request, env, ctx, getStub) {
  if (
    env.TELEGRAM_WEBHOOK_SECRET &&
    request.headers.get("x-telegram-bot-api-secret-token") !== env.TELEGRAM_WEBHOOK_SECRET
  ) {
    return new Response("forbidden", { status: 403 });
  }

  let update;
  try {
    update = await request.json();
  } catch {
    return new Response("ok");
  }

  ctx.waitUntil(
    processUpdate(update, env, getStub).catch(async (e) => {
      try {
        await sendOwnerAlert(env, `❌ خطای پنل: ${esc(e.message || e)}`);
      } catch {}
    })
  );

  return new Response("ok"); // فوری، قبل از انجام کار
}

async function processUpdate(update, env, getStub) {
  const cq = update.callback_query;
  const msg = update.message || update.edited_message;
  const from = cq?.from?.id ?? msg?.from?.id;
  const chat = cq?.message?.chat?.id ?? msg?.chat?.id;
  const owner = env.TELEGRAM_OWNER_CHAT_ID;

  if (!owner) {
    // fail-closed + راهنمای نصب
    if (msg?.text?.startsWith("/start")) {
      await sendMessage(env, chat, {
        text: `🔐 <code>TELEGRAM_OWNER_CHAT_ID</code> تنظیم نشده.\nChat ID تو: <code>${chat}</code>\nبا <code>wrangler secret put TELEGRAM_OWNER_CHAT_ID</code> ست کن.`,
      });
    }
    return;
  }

  if (String(from) !== String(owner) || String(chat) !== String(owner)) {
    if (cq) await answerCb(env, cq.id, "⛔ اجازه نداری");
    return;
  }

  if (cq) return handleCallback(cq, env, getStub);
  if (msg?.text) return handleMessage(msg, env, getStub);
}

async function handleMessage(msg, env, getStub) {
  const chatId = msg.chat.id;
  const msgId = msg.message_id;
  const text = msg.text.trim();
  const stub = getStub(env);

  // ۱. اگر پیام دستوری (/) است:
  if (text.startsWith("/")) {
    await stub.tgClearState(chatId);
    const [cmdRaw, ...args] = text.split(/\s+/);
    const cmd = cmdRaw.replace(/@\S+$/, "").toLowerCase();

    switch (cmd) {
      case "/start":
      case "/menu": {
        const v = V.homeView(
          await stub.getStatus(),
          await stub.getStats({ sinceMs: 24 * 3600e3 })
        );
        await sendMessage(env, chatId, v);
        await syncBotCommands(env).catch(() => {});
        return;
      }
      case "/status": {
        await sendMessage(env, chatId, V.statusView(await stub.getStatus()));
        return;
      }
      case "/models": {
        await sendMessage(env, chatId, V.modelsListView(await stub.listModels(), "chat", 0));
        return;
      }
      case "/keys": {
        await sendMessage(env, chatId, V.keysListView(await stub.listKeys({ reveal: false }), 0));
        return;
      }
      case "/priority": {
        const mode = ["auto", "fast", "stable"].includes(args[0]?.toLowerCase())
          ? args[0].toLowerCase()
          : "auto";
        await sendMessage(
          env,
          chatId,
          V.priorityView({ models: await stub.listModels(), kind: "chat", mode })
        );
        return;
      }
      case "/logs": {
        const limit = [10, 25].includes(Number(args[0])) ? Number(args[0]) : 10;
        const status = args[1] || null;
        const filter = status === "error" ? "e" : status === "success" ? "s" : "a";
        const raw = await stub.getLogs({ limit: limit + 1, status, offset: 0 });
        const hasNext = raw.length > limit;
        const logs = hasNext ? raw.slice(0, limit) : raw;
        await sendMessage(
          env,
          chatId,
          V.logsView({ logs, filter, limit, offset: 0, hasNext })
        );
        return;
      }
      case "/stats": {
        const hours = Number(args[0]) || 24;
        await sendMessage(
          env,
          chatId,
          V.statsView(await stub.getStats({ sinceMs: hours * 3600e3 }), hours)
        );
        return;
      }
      case "/cancel": {
        await sendMessage(env, chatId, {
          text: "عملیات لغو شد ✅ برای منوی اصلی /menu را ارسال کن.",
        });
        return;
      }
      case "/help": {
        await sendMessage(env, chatId, { text: HELP_TEXT });
        return;
      }

      // Legacy Commands
      case "/addmodel": {
        const res = await L.cmdAddModel(stub, args);
        await sendMessage(env, chatId, { text: res });
        return;
      }
      case "/setprio": {
        const res = await L.cmdSetPrio(stub, args);
        await sendMessage(env, chatId, { text: res });
        return;
      }
      case "/addkey": {
        const res = await L.cmdAddKey(stub, args);
        await sendMessage(env, chatId, { text: res });
        return;
      }
      case "/delmodel": {
        const res = await L.cmdDelModel(stub, args);
        await sendMessage(env, chatId, { text: res });
        return;
      }
      case "/delkey": {
        const res = await L.cmdDelKey(stub, args);
        await sendMessage(env, chatId, { text: res });
        return;
      }
      case "/enablemodel": {
        const res = await L.cmdToggleModel(stub, args, true);
        await sendMessage(env, chatId, { text: res });
        return;
      }
      case "/disablemodel": {
        const res = await L.cmdToggleModel(stub, args, false);
        await sendMessage(env, chatId, { text: res });
        return;
      }
      case "/enablekey": {
        const res = await L.cmdToggleKey(stub, args, true);
        await sendMessage(env, chatId, { text: res });
        return;
      }
      case "/disablekey": {
        const res = await L.cmdToggleKey(stub, args, false);
        await sendMessage(env, chatId, { text: res });
        return;
      }
      case "/seed": {
        const res = await L.cmdSeed(stub);
        await sendMessage(env, chatId, { text: res });
        return;
      }
      default: {
        await sendMessage(env, chatId, {
          text: "دستور شناخته‌نشد. برای راهنما /help یا برای منو /menu را بفرست.",
        });
        return;
      }
    }
  }

  // ۲. متن عادی غیردستوری: بررسی ویزارد فعال در state
  const state = await stub.tgGetState(chatId);
  if (state) {
    const res = await W.processWizardMessage({ text, state, chatId, msgId, env, stub });
    if (res) {
      if (res.view) {
        const targetPanelId = state.panel;
        if (targetPanelId) {
          await editMessage(env, chatId, targetPanelId, res.view);
          if (res.state) {
            await stub.tgSetState(chatId, { ...res.state, panel: targetPanelId });
          }
        } else {
          const sent = await sendMessage(env, chatId, res.view);
          if (res.state && sent?.result?.message_id) {
            await stub.tgSetState(chatId, { ...res.state, panel: sent.result.message_id });
          }
        }
      }
      return;
    }
  }

  // ۳. متن عادی بدون state: فقط صفحه‌ی خانه را نشان بده
  const home = V.homeView(
    await stub.getStatus(),
    await stub.getStats({ sinceMs: 24 * 3600e3 })
  );
  await sendMessage(env, chatId, home);
}
