import { esc, clip, btn, kb, navRow, view } from "./kit.js";
import { deleteMessage } from "./api.js";

export function maskKey(key) {
  if (!key || key.length < 10) return "****";
  return `${key.slice(0, 6)}...${key.slice(-4)}`;
}

export function detectProvider(keyText) {
  const k = keyText.trim();
  if (k.startsWith("sk-or-")) return "openrouter";
  if (k.startsWith("AIza") || k.startsWith("AQ.")) return "google";
  return null;
}

export function parseLimits(str) {
  if (!str) return null;
  const parts = str.trim().split(/\s+/).map(Number);
  if (parts.length === 2 && parts.every((n) => Number.isInteger(n) && n > 0)) {
    return { rpm: parts[0], rpd: parts[1] };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Wizard Step Views
// ---------------------------------------------------------------------------

export function modelWizardKindView() {
  const text = [
    `➕ <b>افزودن مدل — قدم ۱ از ۵</b>`,
    `نوع مدل را انتخاب کن:`,
  ].join("\n");
  const markup = kb(
    [btn("💬 چت (Text & Vision)", "w", "k", "chat")],
    [btn("🔊 TTS (متن به گفتار)", "w", "k", "tts")],
    [btn("🧮 Embedding (امبدینگ)", "w", "k", "embedding")],
    [btn("✖️ انصراف", "x")]
  );
  return view(text, markup);
}

export function modelWizardProviderView(kind) {
  const text = [
    `➕ <b>افزودن مدل — قدم ۲ از ۵</b>`,
    `نوع: <b>${esc(kind)}</b>`,
    `ارائه‌دهنده (Provider) را انتخاب کن:`,
  ].join("\n");
  const markup = kb(
    [btn("Google AI Studio", "w", "p", "google"), btn("OpenRouter", "w", "p", "openrouter")],
    [btn("✖️ انصراف", "x")]
  );
  return view(text, markup);
}

export function modelWizardNameView(kind, provider) {
  const example =
    provider === "openrouter"
      ? "meta-llama/llama-3.3-70b-instruct:free"
      : kind === "tts"
      ? "gemini-2.5-flash-preview-tts"
      : kind === "embedding"
      ? "gemini-embedding-2"
      : "gemini-3.6-flash";

  const text = [
    `➕ <b>افزودن مدل — قدم ۳ از ۵</b>`,
    `نوع: <b>${esc(kind)}</b> · Provider: <b>${esc(provider)}</b>`,
    ``,
    `نام دقیق مدل را ارسال کن:`,
    `مثال: <code>${example}</code>`,
  ].join("\n");
  return view(text, kb([btn("✖️ انصراف", "x")]));
}

export function modelWizardLimitsView(d) {
  const text = [
    `➕ <b>افزودن مدل — قدم ۴ از ۵</b>`,
    `مدل: <code>${esc(d.name)}</code>`,
    ``,
    `حد مجاز (rpm rpd) را انتخاب کن یا متنی بفرست (مثلاً <code>5 20</code>):`,
  ].join("\n");

  const markup = kb(
    [btn("5 rpm · 20 rpd", "w", "l", "5", "20")],
    [btn("10 rpm · 100 rpd", "w", "l", "10", "100")],
    [btn("20 rpm · 200 rpd", "w", "l", "20", "200")],
    [btn("✖️ انصراف", "x")]
  );
  return view(text, markup);
}

export function modelWizardThinkingView(d) {
  const text = [
    `➕ <b>افزودن مدل — قدم ۵ از ۵</b>`,
    `مدل: <code>${esc(d.name)}</code> · rpm: ${d.rpm} · rpd: ${d.rpd}`,
    ``,
    `سطوح پشتیبانی‌شده‌ی Thinking را انتخاب کن:`,
  ].join("\n");

  const markup = kb(
    [btn("minimal → high (پیش‌فرض high)", "w", "th", "std_high")],
    [btn("minimal → high (پیش‌فرض medium)", "w", "th", "std_med")],
    [btn("بدون Thinking", "w", "th", "none")],
    [btn("✖️ انصراف", "x")]
  );
  return view(text, markup);
}

export function modelWizardConfirmView(d) {
  const levels = d.levels || [];
  const text = [
    `➕ <b>تأیید نهایی افزودن مدل</b>`,
    `━━━━━━━━━━━━━━`,
    `نام: <code>${esc(d.name)}</code>`,
    `نوع: <b>${esc(d.kind)}</b> · Provider: <b>${esc(d.provider)}</b>`,
    `حدود: <b>rpm ${d.rpm}</b> · <b>rpd ${d.rpd}</b>`,
    `Thinking: ${levels.length ? esc(levels.join(", ")) : "(ندارد)"} — پیش‌فرض: <code>${esc(d.defaultThinking || "-")}</code>`,
    ``,
    `آیا ذخیره شود؟`,
  ].join("\n");

  const markup = kb(
    [btn("✅ ثبت نهایی", "w", "c")],
    [btn("✖️ انصراف", "x")]
  );
  return view(text, markup);
}

export function keyWizardStartView() {
  const text = [
    `🔑 <b>افزودن کلید جدید</b>`,
    `کلید(ها) را بفرست — هر خط یک کلید.`,
    `Provider بر اساس پیشوند (AIza / AQ. → Google، sk-or- → OpenRouter) خودکار تشخیص داده می‌شود.`,
  ].join("\n");
  return view(text, kb([btn("✖️ انصراف", "x")]));
}

export function keyWizardAskProviderView(rawKey) {
  const text = [
    `🔑 <b>انتخاب Provider</b>`,
    `ارائه‌دهنده‌ی کلید <code>${esc(clip(rawKey, 12))}...</code> تشخیص داده نشد.`,
    `کدام را تنظیم کنیم؟`,
  ].join("\n");
  const markup = kb(
    [btn("Google AI Studio", "ak", "p", "google"), btn("OpenRouter", "ak", "p", "openrouter")],
    [btn("✖️ انصراف", "x")]
  );
  return view(text, markup);
}

export function editNumView(model, field, errorMsg) {
  const text = [
    `✏️ <b>ویرایش عددی ${esc(field)}</b> — <code>${esc(model.name)}</code>`,
    errorMsg ? `\n⚠️ <b>${esc(errorMsg)}</b>\n` : ``,
    `عدد صحیح مثبت جدید برای <code>${esc(field)}</code> را بفرست:`,
  ].join("\n");
  return view(text, kb([btn("✖️ انصراف", "x")]));
}

export function renameKeyView(key, errorMsg) {
  const text = [
    `✏️ <b>تغییر نام کلید #${key.id}</b>`,
    errorMsg ? `\n⚠️ <b>${esc(errorMsg)}</b>\n` : ``,
    `نام جدید (label) را بفرست (مثلاً <code>key-3</code>):`,
  ].join("\n");
  return view(text, kb([btn("✖️ انصراف", "x")]));
}

// ---------------------------------------------------------------------------
// Wizard Input Processor
// ---------------------------------------------------------------------------

export async function processWizardMessage({ text, state, chatId, msgId, env, stub }) {
  // پاک‌سازی فوری پیام حاوی کلید یا ورودی کاربر
  if (msgId) {
    await deleteMessage(env, chatId, msgId).catch(() => {});
  }

  const { t, step, d, panel } = state;

  if (t === "add_model") {
    if (step === 3) {
      // Name input
      const cleanName = text.trim();
      if (!/^[\w.\-:/]{2,100}$/.test(cleanName)) {
        return {
          view: modelWizardNameView(d.kind, d.provider),
          toast: "⚠️ نام مدل نامعتبر است (طول ۲ تا ۱۰۰، کاراکترهای مجاز: حروف، اعداد، . _ - : /)",
        };
      }
      const existing = await stub.getModel(cleanName).catch(() => null);
      const all = await stub.listModels().catch(() => []);
      if (existing || all.some((m) => m.name === cleanName)) {
        return {
          view: modelWizardNameView(d.kind, d.provider),
          toast: "⚠️ مدلی با این نام از قبل وجود دارد",
        };
      }
      const nextData = { ...d, name: cleanName };
      return {
        view: modelWizardLimitsView(nextData),
        state: { ...state, step: 4, d: nextData },
      };
    }
    if (step === 4) {
      // Text rpm rpd input (e.g., "5 20")
      const parsed = parseLimits(text);
      if (!parsed) {
        return {
          view: modelWizardLimitsView(d),
          toast: "⚠️ فرمت عدد نامعتبر. دو عدد مثبت مثل 5 20 بفرست.",
        };
      }
      const nextData = { ...d, rpm: parsed.rpm, rpd: parsed.rpd };
      if (d.kind === "chat") {
        return {
          view: modelWizardThinkingView(nextData),
          state: { ...state, step: 5, d: nextData },
        };
      }
      // Non-chat kinds skip thinking step
      const finalData = { ...nextData, levels: [], defaultThinking: null };
      return {
        view: modelWizardConfirmView(finalData),
        state: { ...state, step: 6, d: finalData },
      };
    }
  }

  if (t === "add_key") {
    // Each line a key
    const rawKeys = text
      .split("\n")
      .map((s) => s.trim())
      .filter((s) => s.length >= 20 && !/\s/.test(s));

    if (!rawKeys.length) {
      return {
        view: keyWizardStartView(),
        toast: "⚠️ کلید معتبری یافت نشد (حداقل ۲۰ کاراکتر، بدون فاصله).",
      };
    }

    const firstKey = rawKeys[0];
    const prov = detectProvider(firstKey);
    if (!prov && rawKeys.length === 1) {
      // Ask provider for this single key
      return {
        view: keyWizardAskProviderView(firstKey),
        state: { ...state, step: "ask_prov", d: { pendingKey: firstKey } },
      };
    }

    // Process bulk insert
    const added = [];
    const allKeys = await stub.listKeys().catch(() => []);
    let maxNum = 0;
    for (const k of allKeys) {
      const match = (k.label || "").match(/^(?:key|or)-(\d+)$/);
      if (match) maxNum = Math.max(maxNum, Number(match[1]));
    }

    for (const keyStr of rawKeys) {
      maxNum++;
      const keyProv = detectProvider(keyStr) || "google";
      const label = keyProv === "openrouter" ? `or-${maxNum}` : `key-${maxNum}`;
      await stub.addKey({ api_key: keyStr, label, provider: keyProv });
      added.push({ label, provider: keyProv, masked: maskKey(keyStr) });
    }

    await stub.tgClearState(chatId);
    const addedMask = added.map((a) => `• <code>${esc(a.label)}</code> [${esc(a.provider)}] — <code>${esc(a.masked)}</code>`).join("\n");
    return {
      view: view(
        `✅ <b>${added.length} کلید با موفقیت اضافه شد</b>\n\n` + addedMask,
        kb([btn("🔑 کلیدها", "kl", 0)], navRow("h"))
      ),
      toast: "کلیدها ثبت شدند",
    };
  }

  if (t === "edit_num") {
    const val = Number(text.trim());
    const model = await stub.getModel(d.modelId);
    if (!Number.isInteger(val) || val < 1) {
      return {
        view: editNumView(model || { name: d.modelId }, d.field, "عدد صحیح مثبت بفرست"),
      };
    }
    const patch = { [d.field]: val };
    await stub.updateModel(model.name, patch);
    await stub.tgClearState(chatId);
    const updated = await stub.getModel(d.modelId);
    return {
      view: (await import("./views.js")).modelLimitsView(updated),
      toast: "ذخیره شد ✅",
    };
  }

  if (t === "rename_key") {
    const newLabel = text.trim();
    if (!newLabel || newLabel.length > 50) {
      const keys = await stub.listKeys({ reveal: true });
      const key = keys.find((k) => k.id === d.keyId);
      return {
        view: renameKeyView(key || { id: d.keyId }, "نام نامعتبر است (حداکثر ۵۰ کاراکتر)"),
      };
    }
    await stub.updateKey(d.keyId, { label: newLabel });
    await stub.tgClearState(chatId);
    const keys = await stub.listKeys({ reveal: true });
    const key = keys.find((k) => k.id === d.keyId);
    const status = await stub.getStatus();
    return {
      view: (await import("./views.js")).keyDetailView(key, status),
      toast: "نام تغییر یافت ✅",
    };
  }

  return null;
}
