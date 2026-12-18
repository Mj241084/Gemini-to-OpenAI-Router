import { deleteMessage } from "./api.js";
import * as defaultV from "./views.js";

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
// Wizard Input Processor
// ---------------------------------------------------------------------------

export async function processWizardMessage({ text, state, chatId, msgId, env, stub, V = defaultV }) {
  // پاک‌سازی فوری پیام حاوی کلید یا ورودی کاربر
  if (msgId) {
    await deleteMessage(env, chatId, msgId).catch(() => {});
  }

  const { t, step, d } = state;

  if (t === "add_model") {
    if (step === 3) {
      // Name input
      const cleanName = text.trim();
      if (!/^[\w.\-:/]{2,100}$/.test(cleanName)) {
        return {
          view: V.modelWizardNameView(
            d.kind,
            d.provider,
            "⚠️ نام مدل نامعتبر است (طول ۲ تا ۱۰۰، کاراکترهای مجاز: حروف، اعداد، . _ - : /)"
          ),
        };
      }
      const existing = await stub.getModel(cleanName).catch(() => null);
      const all = await stub.listModels().catch(() => []);
      if (existing || all.some((m) => m.name === cleanName)) {
        return {
          view: V.modelWizardNameView(d.kind, d.provider, "⚠️ مدلی با این نام از قبل وجود دارد"),
        };
      }
      const nextData = { ...d, name: cleanName };
      return {
        view: V.modelWizardLimitsView(nextData),
        state: { ...state, step: 4, d: nextData },
      };
    }
    if (step === 4) {
      // Text rpm rpd input (e.g., "5 20")
      const parsed = parseLimits(text);
      if (!parsed) {
        return {
          view: V.modelWizardLimitsView(d, "⚠️ فرمت عدد نامعتبر. دو عدد مثبت مثل 5 20 بفرست."),
        };
      }
      const nextData = { ...d, rpm: parsed.rpm, rpd: parsed.rpd };
      if (d.kind === "chat") {
        return {
          view: V.modelWizardThinkingView(nextData),
          state: { ...state, step: 5, d: nextData },
        };
      }
      // Non-chat kinds skip thinking step
      const finalData = { ...nextData, levels: [], defaultThinking: null };
      return {
        view: V.modelWizardConfirmView(finalData),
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
        view: V.keyWizardStartView("⚠️ کلید معتبری یافت نشد (حداقل ۲۰ کاراکتر، بدون فاصله)."),
      };
    }

    const firstKey = rawKeys[0];
    const prov = detectProvider(firstKey);
    if (!prov && rawKeys.length === 1) {
      // Ask provider for this single key
      return {
        view: V.keyWizardAskProviderView(firstKey),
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
    return {
      view: V.keyWizardDoneView(added),
      toast: "کلیدها ثبت شدند",
    };
  }

  if (t === "edit_num") {
    const val = Number(text.trim());
    const model = await stub.getModel(d.modelId);
    if (!Number.isInteger(val) || val < 1) {
      return {
        view: V.editNumView(model || { id: d.modelId, name: String(d.modelId) }, d.field, "عدد صحیح مثبت بفرست"),
      };
    }
    const patch = { [d.field]: val };
    await stub.updateModel(model.name, patch);
    await stub.tgClearState(chatId);
    const updated = await stub.getModel(d.modelId);
    return {
      view: V.modelLimitsView(updated),
      toast: "ذخیره شد ✅",
    };
  }

  if (t === "rename_key") {
    const newLabel = text.trim();
    if (!newLabel || newLabel.length > 50) {
      const keys = await stub.listKeys({ reveal: true });
      const key = keys.find((k) => k.id === d.keyId);
      return {
        view: V.renameKeyView(key || { id: d.keyId }, "نام نامعتبر است (حداکثر ۵۰ کاراکتر)"),
      };
    }
    await stub.updateKey(d.keyId, { label: newLabel });
    await stub.tgClearState(chatId);
    const keys = await stub.listKeys({ reveal: false });
    const status = await stub.getStatus();
    return {
      view: V.keyScreen(keys, status, d.keyId, 0),
      toast: "نام تغییر یافت ✅",
    };
  }

  return null;
}
