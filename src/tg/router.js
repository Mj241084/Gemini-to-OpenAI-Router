import { answerCb, editMessage, sendMessage, deleteMessage, tg } from "./api.js";
import { clip, esc, btn, kb, navRow, view } from "./kit.js";
import * as V from "./views.js";
import * as W from "./wizard.js";
import { SEED_MODELS, SEED_KEYS } from "../config.js";

const KEEP_STATE = new Set(["w", "ak", "mv", "kn"]); // این routeها خودشون state رو مدیریت می‌کنن

export const BOT_COMMANDS = [
  { command: "menu", description: "منوی اصلی پنل مدیریت" },
  { command: "status", description: "وضعیت لحظه‌ای مدل‌ها و کلیدها" },
  { command: "models", description: "مدیریت مدل‌ها" },
  { command: "keys", description: "مدیریت کلیدها" },
  { command: "priority", description: "تغییر اولویت مدل‌ها" },
  { command: "logs", description: "لاگ‌های اخیر" },
  { command: "stats", description: "آمار درخواست‌ها و توکن‌ها" },
  { command: "cancel", description: "لغو عملیات فعلی" },
  { command: "help", description: "راهنمای پنل و میان‌برها" },
];

export async function syncBotCommands(env) {
  return tg(env, "setMyCommands", { commands: BOT_COMMANDS });
}

const ROUTES = {
  noop: async () => ({}),
  dm: async ({ env, chatId, msgId }) => {
    if (chatId && msgId) await deleteMessage(env, chatId, msgId).catch(() => {});
    return {};
  },
  h: async ({ stub }) => ({
    view: V.homeView(await stub.getStatus(), await stub.getStats({ sinceMs: 24 * 3600e3 })),
  }),
  x: async ({ stub, chatId }) => {
    await stub.tgClearState(chatId);
    return {
      view: V.homeView(await stub.getStatus(), await stub.getStats({ sinceMs: 24 * 3600e3 })),
      toast: "لغو شد",
    };
  },
  st: async ({ stub }) => ({
    view: V.statusView(await stub.getStatus()),
    toast: "به‌روز شد",
  }),

  // ---- Models ----
  ml: async ({ stub, a }) => ({
    view: V.modelsListView(await stub.listModels(), a[0] || "chat", Number(a[1] || 0)),
  }),
  md: async ({ stub, a }) => ({
    view: V.modelView(await stub.getStatus(), await stub.getModel(+a[0])),
  }),
  mt: async ({ stub, a }) => {
    const id = +a[0];
    const enable = a[1] === "1";
    const m = await stub.getModel(id);
    if (!m) throw new Error("مدل پیدا نشد");
    await stub.updateModel(m.name, { enabled: enable });
    const toast = enable ? "فعال شد ✅" : "غیرفعال شد ⛔";
    if (a[2] === "l") {
      return {
        view: V.modelsListView(await stub.listModels(), m.kind || "chat", Number(a[3] || 0)),
        toast,
      };
    }
    return {
      view: V.modelView(await stub.getStatus(), await stub.getModel(m.id)),
      toast,
    };
  },
  mx: async ({ stub, a }) => ({
    view: V.modelDeleteConfirmView(await stub.getModel(+a[0])),
  }),
  mxy: async ({ stub, a }) => {
    const m = await stub.getModel(+a[0]);
    if (!m) throw new Error("مدل پیدا نشد");
    await stub.deleteModel(m.name);
    return {
      view: V.modelsListView(await stub.listModels(), m.kind || "chat", 0),
      toast: "مدل حذف شد 🗑",
    };
  },
  mb: async ({ stub, a }) => {
    const id = +a[0];
    await stub.resetModelBreaker(id);
    const r = await stub.resetCooldowns({ modelId: id });
    return {
      view: V.modelView(await stub.getStatus(), await stub.getModel(id)),
      toast: `ریست شد ✅ (${r.cleared || 0} کلید)`,
    };
  },
  mr: async ({ stub, a }) => ({
    view: V.modelLimitsView(await stub.getModel(+a[0])),
  }),
  ms: async ({ stub, a }) => {
    const id = +a[0];
    const field = a[1] === "rpd" ? "rpd" : "rpm";
    const delta = Number(a[2] || 0);
    const m = await stub.getModel(id);
    if (!m) throw new Error("مدل پیدا نشد");
    const nextVal = Math.max(1, (m[field] || 1) + delta);
    await stub.updateModel(m.name, { [field]: nextVal });
    return {
      view: V.modelLimitsView(await stub.getModel(id)),
      toast: `${field} = ${nextVal}`,
    };
  },
  mv: async ({ stub, a }) => {
    const id = +a[0];
    const field = a[1] === "rpd" ? "rpd" : "rpm";
    const m = await stub.getModel(id);
    if (!m) throw new Error("مدل پیدا نشد");
    return {
      view: W.editNumView(m, field),
      state: { t: "edit_num", step: 1, d: { modelId: id, field } },
    };
  },
  mth: async ({ stub, a }) => ({
    view: V.modelThinkingView(await stub.getModel(+a[0])),
  }),
  mthv: async ({ stub, a }) => {
    const id = +a[0];
    const level = a[1];
    const m = await stub.getModel(id);
    if (!m) throw new Error("مدل پیدا نشد");
    await stub.updateModel(m.name, { default_thinking: level });
    return {
      view: V.modelView(await stub.getStatus(), await stub.getModel(id)),
      toast: `Thinking پیش‌فرض: ${level} ✅`,
    };
  },

  // ---- Priority ----
  pr: async ({ stub, a }) => ({
    view: V.priorityView({
      models: await stub.listModels(),
      kind: a[0] || "chat",
      mode: a[1] || "auto",
    }),
  }),
  pm: async ({ stub, a }) => {
    const [id, mode, dir, from] = [+a[0], a[1] || "auto", a[2], a[3]];
    const r = await stub.swapModelOrder({ modelId: id, direction: dir, mode });
    const m = await stub.getModel(id);
    const toast = r.moved ? `جایگاه ${r.position} از ${r.total} ✅` : "همین‌جاست";
    if (from === "d") {
      return {
        view: V.modelView(await stub.getStatus(), m),
        toast,
      };
    }
    return {
      view: V.priorityView({ models: await stub.listModels(), kind: m.kind || "chat", mode }),
      toast,
    };
  },

  // ---- Keys ----
  kl: async ({ stub, a }) => ({
    view: V.keysListView(await stub.listKeys({ reveal: false }), Number(a[0] || 0)),
  }),
  kd: async ({ stub, a }) => {
    const id = +a[0];
    const keys = await stub.listKeys({ reveal: false });
    return {
      view: V.keyDetailView(keys.find((k) => k.id === id), await stub.getStatus()),
    };
  },
  kt: async ({ stub, a }) => {
    const id = +a[0];
    const enable = a[1] === "1";
    await stub.updateKey(id, { enabled: enable });
    const toast = enable ? "فعال شد ✅" : "غیرفعال شد ⛔";
    if (a[2] === "l") {
      return {
        view: V.keysListView(await stub.listKeys({ reveal: false }), Number(a[3] || 0)),
        toast,
      };
    }
    const keys = await stub.listKeys({ reveal: false });
    return {
      view: V.keyDetailView(keys.find((k) => k.id === id), await stub.getStatus()),
      toast,
    };
  },
  kx: async ({ stub, a }) => {
    const id = +a[0];
    const keys = await stub.listKeys({ reveal: false });
    return {
      view: V.keyDeleteConfirmView(keys.find((k) => k.id === id)),
    };
  },
  kxy: async ({ stub, a }) => {
    await stub.deleteKey(+a[0]);
    return {
      view: V.keysListView(await stub.listKeys({ reveal: false }), 0),
      toast: "کلید حذف شد 🗑",
    };
  },
  kc: async ({ stub, a }) => {
    const id = +a[0];
    const r = await stub.resetCooldowns({ keyId: id });
    const keys = await stub.listKeys({ reveal: false });
    return {
      view: V.keyDetailView(keys.find((k) => k.id === id), await stub.getStatus()),
      toast: `ریست شد ✅ (${r.cleared || 0} مورد)`,
    };
  },
  kn: async ({ stub, a }) => {
    const id = +a[0];
    const keys = await stub.listKeys({ reveal: false });
    const k = keys.find((x) => x.id === id);
    if (!k) throw new Error("کلید پیدا نشد");
    return {
      view: W.renameKeyView(k),
      state: { t: "rename_key", step: 1, d: { keyId: id } },
    };
  },
  kv: async ({ stub, env, chatId, a }) => {
    const id = +a[0];
    const keys = await stub.listKeys({ reveal: true });
    const k = keys.find((x) => x.id === id);
    if (!k) throw new Error("کلید پیدا نشد");
    await sendMessage(env, chatId, V.keyRevealView(k));
    return { toast: "در پیام جدید ارسال شد 👁" };
  },

  // ---- Logs & Stats ----
  lg: async ({ stub, a }) => {
    const filter = ["a", "e", "s"].includes(a[0]) ? a[0] : "a";
    const limit = [10, 25].includes(Number(a[1])) ? Number(a[1]) : 10;
    const offset = Math.max(0, Number(a[2] || 0));
    const statusParam = filter === "e" ? "error" : filter === "s" ? "success" : null;
    const raw = await stub.getLogs({ limit: limit + 1, status: statusParam, offset });
    const hasNext = raw.length > limit;
    const logs = hasNext ? raw.slice(0, limit) : raw;
    return {
      view: V.logsView({ logs, filter, limit, offset, hasNext }),
    };
  },
  sx: async ({ stub, a }) => {
    const hours = [1, 6, 24, 168].includes(Number(a[0])) ? Number(a[0]) : 24;
    return {
      view: V.statsView(await stub.getStats({ sinceMs: hours * 3600e3 }), hours),
    };
  },

  // ---- Tools ----
  tl: async ({ stub, env, a }) => {
    const sub = a[0];
    if (!sub) return { view: V.toolsView() };
    if (sub === "seed") return { view: V.seedConfirmView() };
    if (sub === "seedy") {
      for (const m of SEED_MODELS) await stub.addModel(m);
      await stub.addKeysBulk(SEED_KEYS);
      return {
        view: V.toolsView(),
        toast: `✅ ${SEED_MODELS.length} مدل و ${SEED_KEYS.length} کلید seed شد`,
      };
    }
    if (sub === "rc") {
      const r = await stub.resetCooldowns({});
      return {
        view: V.toolsView(),
        toast: `🔄 ${r.cleared || 0} cooldown ریست شد`,
      };
    }
    if (sub === "cmds") {
      await syncBotCommands(env);
      return {
        view: V.toolsView(),
        toast: "📋 منوی دستورات ثبت شد ✅",
      };
    }
    if (sub === "wh") {
      const info = await tg(env, "getWebhookInfo");
      return { view: V.webhookInfoView(info) };
    }
    return { view: V.toolsView() };
  },

  // ---- Add Model Wizard ----
  w: async ({ stub, chatId, a }) => {
    const sub = a[0];
    if (sub === "s") {
      return {
        view: W.modelWizardKindView(),
        state: { t: "add_model", step: 1, d: {} },
      };
    }
    const st = await stub.tgGetState(chatId);
    if (!st || st.t !== "add_model") {
      return { view: W.modelWizardKindView(), state: { t: "add_model", step: 1, d: {} } };
    }

    if (sub === "k") {
      const kind = a[1];
      const nextD = { ...st.d, kind };
      if (kind !== "chat") {
        nextD.provider = "google";
        return {
          view: W.modelWizardNameView(kind, "google"),
          state: { ...st, step: 3, d: nextD },
        };
      }
      return {
        view: W.modelWizardProviderView(kind),
        state: { ...st, step: 2, d: nextD },
      };
    }
    if (sub === "p") {
      const provider = a[1];
      const nextD = { ...st.d, provider };
      return {
        view: W.modelWizardNameView(nextD.kind, provider),
        state: { ...st, step: 3, d: nextD },
      };
    }
    if (sub === "l") {
      const rpm = Number(a[1]);
      const rpd = Number(a[2]);
      const nextD = { ...st.d, rpm, rpd };
      if (nextD.kind === "chat") {
        return {
          view: W.modelWizardThinkingView(nextD),
          state: { ...st, step: 5, d: nextD },
        };
      }
      const finalD = { ...nextD, levels: [], defaultThinking: null };
      return {
        view: W.modelWizardConfirmView(finalD),
        state: { ...st, step: 6, d: finalD },
      };
    }
    if (sub === "th") {
      const mode = a[1];
      let levels = ["minimal", "low", "medium", "high"];
      let defaultThinking = "high";
      if (mode === "std_med") {
        defaultThinking = "medium";
      } else if (mode === "none") {
        levels = [];
        defaultThinking = null;
      }
      const finalD = { ...st.d, levels, defaultThinking };
      return {
        view: W.modelWizardConfirmView(finalD),
        state: { ...st, step: 6, d: finalD },
      };
    }
    if (sub === "c") {
      const d = st.d;
      const models = await stub.listModels();
      const sameKind = models.filter((m) => (m.kind || "chat") === d.kind);
      const next = (col) => Math.max(0, ...sameKind.map((m) => m[col] ?? 0)) + 1;
      const added = await stub.addModel({
        name: d.name,
        provider: d.provider,
        kind: d.kind,
        order: next("order_num"),
        order_fast: next("order_fast"),
        order_stable: next("order_stable"),
        rpm: d.rpm,
        rpd: d.rpd,
        thinking_levels: d.levels,
        default_thinking: d.defaultThinking,
        enabled: true,
      });
      await stub.tgClearState(chatId);
      return {
        view: V.modelView(await stub.getStatus(), await stub.getModel(added.id)),
        toast: "✅ مدل ثبت شد",
      };
    }
    return {};
  },

  // ---- Add Key Wizard ----
  ak: async ({ stub, chatId, a }) => {
    const sub = a[0];
    if (sub === "s") {
      return {
        view: W.keyWizardStartView(),
        state: { t: "add_key", step: 1, d: {} },
      };
    }
    if (sub === "p") {
      const prov = a[1] === "openrouter" ? "openrouter" : "google";
      const st = await stub.tgGetState(chatId);
      const pendingKey = st?.d?.pendingKey;
      if (!pendingKey) {
        await stub.tgClearState(chatId);
        return {
          view: W.keyWizardStartView(),
          state: { t: "add_key", step: 1, d: {} },
          toast: "کلید منقضی شده، دوباره بفرست",
        };
      }
      const allKeys = await stub.listKeys().catch(() => []);
      let maxNum = 0;
      for (const k of allKeys) {
        const match = (k.label || "").match(/^(?:key|or)-(\d+)$/);
        if (match) maxNum = Math.max(maxNum, Number(match[1]));
      }
      maxNum++;
      const label = prov === "openrouter" ? `or-${maxNum}` : `key-${maxNum}`;
      await stub.addKey({ api_key: pendingKey, label, provider: prov });
      await stub.tgClearState(chatId);
      return {
        view: view(
          `✅ <b>۱ کلید با موفقیت اضافه شد</b>\n\n• <code>${esc(label)}</code> [${esc(prov)}] — <code>${esc(W.maskKey(pendingKey))}</code>`,
          kb([btn("🔑 کلیدها", "kl", 0)], navRow("h"))
        ),
        toast: "کلید ثبت شد ✅",
      };
    }
    return {};
  },
};

// سازگاری عقب‌رو با پیام‌های قدیمی priority
function legacyRoute(raw) {
  const m = raw.match(/^prio_(up|down)_(\d+)_([a-z]+)$/);
  if (!m) return null;
  const [, dir, idStr, mode] = m;
  return ({ stub }) => ROUTES.pm({ stub, a: [idStr, mode, dir] });
}

export async function handleCallback(cq, env, getStub) {
  const stub = getStub(env);
  const raw = cq.data || "";
  const asNew = raw.startsWith("@");
  const [action, ...a] = (asNew ? raw.slice(1) : raw).split(":");
  const chatId = cq.message?.chat?.id;
  const msgId = cq.message?.message_id;
  let out = {};
  try {
    const route = ROUTES[action] ?? legacyRoute(raw);
    if (!route) {
      out = { toast: "این پنل قدیمی است؛ /menu را بزن." };
    } else {
      if (!KEEP_STATE.has(action)) await stub.tgClearState(chatId);
      out = await route({ stub, env, a, chatId, msgId, cq });
    }
  } catch (e) {
    out = { toast: `❌ ${clip(e.message || e, 150)}` };
  }
  await answerCb(env, cq.id, out.toast); // همیشه، فقط یک‌بار
  if (!out.view) return;
  let panelId = msgId;
  if (asNew || !msgId) {
    const r = await sendMessage(env, chatId, out.view);
    panelId = r?.result?.message_id;
  } else {
    await editMessage(env, chatId, msgId, out.view);
  }
  if (out.state) await stub.tgSetState(chatId, { ...out.state, panel: panelId });
}
