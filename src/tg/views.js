import {
  esc,
  clip,
  bar,
  heat,
  fmtDur,
  btn,
  kb,
  navRow,
  view,
  KIND_ICON,
  MODE_LABEL,
} from "./kit.js";
import { prettyUpstreamError } from "./alerts.js";
import { isModelAvailable } from "./derive.js";

export function homeView(status, stats) {
  const models = status?.models || [];
  const enabledModels = models.filter((m) => m.enabled);
  const chatModels = enabledModels.filter((m) => (m.kind || "chat") === "chat");
  const availEnabled = enabledModels.filter(isModelAvailable);
  const availChat = chatModels.filter(isModelAvailable);
  const brokenModels = models.filter((m) => m.circuit_breaker?.unavailable);

  // Deduplicate unique keys across models in status
  const keyMap = new Map();
  for (const m of models) {
    for (const k of m.keys || []) {
      if (!keyMap.has(k.id)) keyMap.set(k.id, k);
    }
  }
  const enabledKeysCount = [...keyMap.values()].filter((k) => k.enabled).length;

  let healthIcon = "🟢";
  let healthLabel = "سالم";
  if (availChat.length === 0) {
    healthIcon = "🔴";
    healthLabel = enabledModels.length === 0 ? "مدلی فعال نیست" : "هیچ مدل چتی در دسترس نیست";
  } else if (availEnabled.length < enabledModels.length) {
    healthIcon = "🟡";
    healthLabel = "ناپایدار (برخی مدل‌ها محدود)";
  }

  const t = stats?.totals || {};
  const reqs = t.requests || 0;
  const ok = t.successes || 0;
  const okPct = reqs > 0 ? Math.round((ok / reqs) * 100) : 100;
  const statsLine = reqs > 0
    ? `📈 24h: ${reqs.toLocaleString("en-US")} درخواست · ✅ ${okPct}%`
    : `📈 24h: 0 درخواست`;

  const brokenText = brokenModels.length
    ? brokenModels.map((m) => `${esc(m.name)} (${fmtDur(m.circuit_breaker.unavailable_remaining_sec)})`).join("، ")
    : "—";

  const text = [
    `🤖 <b>Gemini Router</b>`,
    `━━━━━━━━━━━━━━`,
    `${healthIcon} ${healthLabel} · ${enabledModels.length} مدل فعال · ${enabledKeysCount} کلید فعال`,
    statsLine,
    `⏸ مدار قطع: ${brokenText}`,
    `🕛 ریست سهمیه‌ی روزانه: ${fmtDur(status?.next_daily_reset_in_sec || 0)} دیگر`,
  ].join("\n");

  const markup = kb(
    [btn("📊 وضعیت", "st"), btn("📦 مدل‌ها", "ml", "chat", 0)],
    [btn("🔀 اولویت", "pr", "chat", "auto"), btn("🔑 کلیدها", "kl", 0)],
    [btn("📜 لاگ‌ها", "lg", "a", 10, 0), btn("📈 آمار", "sx", 24)],
    [btn("➕ مدل جدید", "w", "s"), btn("➕ کلید جدید", "ak", "s")],
    [btn("🛠 ابزارها", "tl")]
  );
  return view(text, markup);
}

export function statusView(status) {
  const models = status?.models || [];
  const lines = [
    `📊 <b>وضعیت سیستم</b>`,
    `🕛 ریست روزانه: ${fmtDur(status?.next_daily_reset_in_sec || 0)} دیگر`,
    ``,
  ];

  if (models.length === 0) {
    lines.push(`هیچ مدلی ثبت نشده. از «➕ مدل جدید» یا «🛠 ابزارها → Seed» استفاده کن.`);
  } else if (models.length > 8) {
    // نمای فشرده‌ی تک‌خطی برای بیش از ۸ مدل تا پیام در سقف تلگرام جا بماند
    for (const m of models) {
      const cb = m.circuit_breaker || {};
      const icon = !m.enabled ? "⛔" : cb.unavailable ? "⏸" : isModelAvailable(m) ? "🟢" : "🟡";
      const enabledKeys = (m.keys || []).filter((k) => k.enabled);
      const readyKeys = enabledKeys.filter(
        (k) => !k.cooling_down && k.minute_used < k.minute_limit && k.day_used < k.day_limit
      );
      const extra = cb.unavailable ? ` · breaker ${fmtDur(cb.unavailable_remaining_sec)}` : "";
      lines.push(
        `${icon} <b>${esc(m.name)}</b> ${KIND_ICON[m.kind || "chat"] || "💬"} #${m.order} · ${readyKeys.length}/${enabledKeys.length} کلید${extra}`
      );
    }
  } else {
    for (const m of models) {
      const cb = m.circuit_breaker || {};
      const kIcon = KIND_ICON[m.kind || "chat"] || "💬";
      const stIcon = m.enabled ? "✅" : "⛔";
      lines.push(`<b>${esc(m.name)}</b> ${kIcon} ${esc(m.provider || "google")} · #${m.order} ${stIcon}`);
      if (cb.unavailable) {
        lines.push(`  ⏸ مدار قطع — ${fmtDur(cb.unavailable_remaining_sec)} دیگه برمی‌گرده`);
      }
      if (!m.keys || m.keys.length === 0) {
        lines.push(`  ⚪ (کلیدی با provider ${esc(m.provider || "google")} ثبت نشده)`);
      } else {
        for (const k of m.keys) {
          const icon = !k.enabled ? "⚪" : k.cooling_down ? "🔴" : heat(Math.max(k.minute_used / (k.minute_limit || 1), k.day_used / (k.day_limit || 1)), 1);
          const label = esc(k.label || `#${k.id}`);
          if (!k.enabled) {
            lines.push(`  ⚪ ${label}  غیرفعال`);
          } else if (k.cooling_down) {
            lines.push(`  🔴 ${label}  cooldown ${fmtDur(k.cooldown_remaining_sec)}`);
          } else {
            lines.push(
              `  ${icon} ${label}  <code>m ${bar(k.minute_used, k.minute_limit)} ${k.minute_used}/${k.minute_limit} · d ${bar(k.day_used, k.day_limit)} ${k.day_used}/${k.day_limit}</code>`
            );
          }
        }
      }
      lines.push(``);
    }
  }

  const markup = kb([btn("🔄 به‌روزرسانی", "st")], navRow("h"));
  return view(lines.join("\n").trim(), markup);
}

export function modelsListView(models, kind = "chat", page = 0) {
  const counts = { chat: 0, tts: 0, embedding: 0 };
  for (const m of models) {
    const k = m.kind || "chat";
    counts[k] = (counts[k] || 0) + 1;
  }
  const list = models
    .filter((m) => (m.kind || "chat") === kind)
    .sort((a, b) => (a.order_num ?? 100) - (b.order_num ?? 100) || a.id - b.id);

  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(list.length / pageSize));
  const safePage = Math.max(0, Math.min(page, totalPages - 1));
  const slice = list.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const tabMeta = [
    ["chat", "Chat"],
    ["tts", "TTS"],
    ["embedding", "Embed"],
  ];

  const rows = [
    tabMeta.map(([k, label]) =>
      btn(`${k === kind ? "• " : ""}${KIND_ICON[k]} ${label} (${counts[k] || 0})`, "ml", k, 0)
    ),
  ];

  for (const m of slice) {
    const icon = m.enabled ? "✅" : "⛔";
    const toggleBtn = m.enabled ? btn("⏸", "mt", m.id, 0, "l", safePage) : btn("▶️", "mt", m.id, 1, "l", safePage);
    rows.push([btn(`${icon} ${clip(m.name, 32)}`, "md", m.id), toggleBtn]);
  }

  if (totalPages > 1) {
    rows.push([
      safePage > 0 ? btn("◀️", "ml", kind, safePage - 1) : btn("▪️", "noop"),
      btn(`${safePage + 1}/${totalPages}`, "noop"),
      safePage < totalPages - 1 ? btn("▶️", "ml", kind, safePage + 1) : btn("▪️", "noop"),
    ]);
  }

  rows.push([btn("➕ مدل جدید", "w", "s")]);
  rows.push(navRow("h"));

  const text = [
    `📦 <b>مدل‌ها</b> — ${KIND_ICON[kind] || "💬"} ${esc(kind)} (${list.length})`,
    list.length === 0 ? `مدلی در این دسته ثبت نشده.` : `روی نام هر مدل بزن تا جزئیات و تنظیماتش باز بشه.`,
  ].join("\n");

  return view(text, kb(...rows));
}

export function modelView(status, model) {
  if (!model) {
    return view(`❌ مدل پیدا نشد.`, kb(navRow("ml:chat:0")));
  }
  const kind = model.kind || "chat";
  const allModels = status?.models || [];
  const sameKind = allModels.filter((m) => (m.kind || "chat") === kind);
  const posIdx = sameKind.findIndex((m) => m.id === model.id || m.name === model.name);
  const posText = posIdx >= 0 ? `${posIdx + 1} از ${sameKind.length}` : `#${model.order_num ?? 100}`;

  const stModel = allModels.find((m) => m.id === model.id || m.name === model.name);
  const cb = stModel?.circuit_breaker || {
    fail_streak: model.fail_streak || 0,
    unavailable: (model.unavailable_until || 0) > Date.now(),
    unavailable_remaining_sec:
      (model.unavailable_until || 0) > Date.now()
        ? Math.ceil((model.unavailable_until - Date.now()) / 1000)
        : 0,
  };
  const keys = stModel?.keys || [];
  const anyKeyCooling = keys.some((k) => k.cooling_down);
  const levels = Array.isArray(model.thinking_levels) ? model.thinking_levels : [];

  const lines = [
    `${KIND_ICON[kind] || "💬"} <b>${esc(model.name)}</b> · ${esc(model.provider || "google")}`,
    `وضعیت: ${model.enabled ? "✅ فعال" : "⛔ غیرفعال"}    جایگاه (${kind === "chat" ? "Auto" : esc(kind)}): ${posText}`,
    `حد مجاز: rpm <code>${model.rpm}</code> · rpd <code>${model.rpd}</code>`,
    `Thinking: ${levels.length ? esc(levels.join(", ")) : "(ندارد)"} — پیش‌فرض: <code>${esc(model.default_thinking ?? "-")}</code>`,
  ];
  if (kind === "chat") {
    lines.push(
      `Order: auto=${model.order_num ?? 100} · fast=${model.order_fast ?? 100} · stable=${model.order_stable ?? 100}`
    );
  }
  if (cb.unavailable) {
    lines.push(`⏸ مدار قطع (${cb.fail_streak} خطا) — ${fmtDur(cb.unavailable_remaining_sec)} دیگه برمی‌گرده`);
  }
  if (keys.length) {
    lines.push(``);
    for (const k of keys) {
      const icon = !k.enabled ? "⚪" : k.cooling_down ? "🔴" : "🟢";
      const label = esc(k.label || `#${k.id}`);
      if (k.cooling_down) {
        lines.push(`${icon} ${label}  cooldown ${fmtDur(k.cooldown_remaining_sec)}`);
      } else {
        lines.push(
          `${icon} ${label}  <code>m ${bar(k.minute_used, k.minute_limit)} ${k.minute_used}/${k.minute_limit} · d ${bar(k.day_used, k.day_limit)} ${k.day_used}/${k.day_limit}</code>`
        );
      }
    }
  }

  const rows = [
    [btn(model.enabled ? "⏸ غیرفعال کن" : "▶️ فعال کن", "mt", model.id, model.enabled ? 0 : 1)],
    [
      btn("⏫", "pm", model.id, "auto", "top", "d"),
      btn("🔼", "pm", model.id, "auto", "up", "d"),
      btn("🔽", "pm", model.id, "auto", "down", "d"),
      btn("⏬", "pm", model.id, "auto", "bottom", "d"),
    ],
    [
      btn("✏️ حدها (rpm/rpd)", "mr", model.id),
      ...(levels.length ? [btn("🧠 Thinking پیش‌فرض", "mth", model.id)] : []),
    ],
  ];
  if (cb.unavailable || anyKeyCooling) {
    rows.push([btn("🔄 ریست breaker/cooldown", "mb", model.id)]);
  }
  rows.push([btn("🗑 حذف", "mx", model.id)]);
  rows.push(navRow(`ml:${kind}:0`));

  return view(lines.join("\n"), kb(...rows));
}

export function modelLimitsView(model) {
  if (!model) return view(`❌ مدل پیدا نشد.`, kb(navRow("ml:chat:0")));
  const text = [
    `✏️ <b>تنظیم حد مجاز</b> — <code>${esc(model.name)}</code>`,
    `<b>rpm: ${model.rpm}</b> · <b>rpd: ${model.rpd}</b>`,
    `با دکمه‌های زیر کم/زیاد کن (حداقل ۱) یا مقدار دقیق رو وارد کن:`,
  ].join("\n");

  const rows = [
    [
      btn("−5", "ms", model.id, "rpm", -5),
      btn("−1", "ms", model.id, "rpm", -1),
      btn(`rpm: ${model.rpm}`, "noop"),
      btn("+1", "ms", model.id, "rpm", 1),
      btn("+5", "ms", model.id, "rpm", 5),
    ],
    [
      btn("−10", "ms", model.id, "rpd", -10),
      btn("−1", "ms", model.id, "rpd", -1),
      btn(`rpd: ${model.rpd}`, "noop"),
      btn("+1", "ms", model.id, "rpd", 1),
      btn("+10", "ms", model.id, "rpd", 10),
    ],
    [btn("✏️ مقدار دقیق rpm", "mv", model.id, "rpm"), btn("✏️ مقدار دقیق rpd", "mv", model.id, "rpd")],
    navRow(`md:${model.id}`),
  ];
  return view(text, kb(...rows));
}

export function modelThinkingView(model) {
  if (!model) return view(`❌ مدل پیدا نشد.`, kb(navRow("ml:chat:0")));
  const levels = Array.isArray(model.thinking_levels) ? model.thinking_levels : [];
  const text = [
    `🧠 <b>Thinking پیش‌فرض</b> — <code>${esc(model.name)}</code>`,
    `مقدار فعلی: <code>${esc(model.default_thinking ?? "-")}</code>`,
  ].join("\n");
  const levelBtns = levels.map((lvl) =>
    btn(`${lvl === model.default_thinking ? "• " : ""}${lvl}`, "mthv", model.id, lvl)
  );
  const rows = [];
  for (let i = 0; i < levelBtns.length; i += 2) rows.push(levelBtns.slice(i, i + 2));
  rows.push(navRow(`md:${model.id}`));
  return view(text, kb(...rows));
}

export function modelDeleteConfirmView(model) {
  if (!model) return view(`❌ مدل پیدا نشد.`, kb(navRow("ml:chat:0")));
  const text = [
    `⚠️ <b>تأیید حذف مدل</b>`,
    `مدل <code>${esc(model.name)}</code> و آمار مصرفش پاک می‌شه.`,
    `مطمئنی؟`,
  ].join("\n");
  return view(text, kb([btn("✅ بله، حذف شود", "mxy", model.id), btn("✖️ انصراف", "md", model.id)]));
}

export function priorityView({ models, kind = "chat", mode = "auto" }) {
  const effMode = kind === "chat" ? mode : "auto"; // fast/stable فقط برای chat
  const col = { auto: "order_num", fast: "order_fast", stable: "order_stable" }[effMode] || "order_num";
  const list = models
    .filter((m) => (m.kind || "chat") === kind)
    .sort((a, b) => (a[col] ?? 100) - (b[col] ?? 100) || a.id - b.id);

  let text =
    `🔀 <b>اولویت مدل‌ها</b> — ${KIND_ICON[kind] || "💬"} ${esc(kind)} · ${MODE_LABEL[effMode] || esc(effMode)}\n` +
    `بالاتر = زودتر امتحان می‌شه.\n\n`;
  const rows = [];
  if (kind === "chat") {
    rows.push(
      ["auto", "fast", "stable"].map((m) =>
        btn(`${m === effMode ? "• " : ""}${MODE_LABEL[m]}`, "pr", kind, m)
      )
    );
  }
  rows.push(
    ["chat", "tts", "embedding"].map((k) =>
      btn(`${k === kind ? "• " : ""}${KIND_ICON[k]} ${k}`, "pr", k, "auto")
    )
  );

  list.forEach((m, i) => {
    const first = i === 0;
    const last = i === list.length - 1;
    text += `${i + 1}. ${m.enabled ? "✅" : "⛔"} <code>${esc(m.name)}</code> <i>${esc(m.provider || "google")}</i>\n`;
    rows.push([
      btn(first ? "▪️" : "⏫", first ? "noop" : `pm:${m.id}:${effMode}:top`),
      btn(first ? "▪️" : "🔼", first ? "noop" : `pm:${m.id}:${effMode}:up`),
      btn(`${i + 1}. ${clip(m.name, 22)}`, "md", m.id),
      btn(last ? "▪️" : "🔽", last ? "noop" : `pm:${m.id}:${effMode}:down`),
      btn(last ? "▪️" : "⏬", last ? "noop" : `pm:${m.id}:${effMode}:bottom`),
    ]);
  });
  if (!list.length) text += "مدلی از این نوع ثبت نشده.\n";
  rows.push(navRow("h"));
  return view(text, kb(...rows));
}

export function keysListView(keys, page = 0) {
  const pageSize = 8;
  const totalPages = Math.max(1, Math.ceil(keys.length / pageSize));
  const safePage = Math.max(0, Math.min(page, totalPages - 1));
  const slice = keys.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const rows = [];
  for (const k of slice) {
    const icon = k.enabled ? "✅" : "⛔";
    const toggleBtn = k.enabled ? btn("⏸", "kt", k.id, 0, "l", safePage) : btn("▶️", "kt", k.id, 1, "l", safePage);
    rows.push([
      btn(`${icon} #${k.id} ${k.label || "-"} [${k.provider || "google"}]`, "kd", k.id),
      toggleBtn,
    ]);
  }
  if (totalPages > 1) {
    rows.push([
      safePage > 0 ? btn("◀️", "kl", safePage - 1) : btn("▪️", "noop"),
      btn(`${safePage + 1}/${totalPages}`, "noop"),
      safePage < totalPages - 1 ? btn("▶️", "kl", safePage + 1) : btn("▪️", "noop"),
    ]);
  }
  rows.push([btn("➕ کلید جدید", "ak", "s")]);
  rows.push(navRow("h"));

  const text = [
    `🔑 <b>کلیدها</b> (${keys.length})`,
    keys.length === 0 ? `کلیدی ثبت نشده.` : `برای جزئیات و ویرایش روی کلید بزن.`,
  ].join("\n");

  return view(text, kb(...rows));
}

export function keyDetailView(key, status) {
  if (!key) return view(`❌ کلید پیدا نشد.`, kb(navRow("kl:0")));
  let dayUsedTotal = 0;
  let cooldownModels = 0;
  for (const m of status?.models || []) {
    const found = (m.keys || []).find((k) => k.id === key.id);
    if (found) {
      dayUsedTotal += found.day_used || 0;
      if (found.cooling_down) cooldownModels++;
    }
  }

  const lines = [
    `🔑 <b>کلید #${key.id}</b> — ${esc(key.label || "(بدون نام)")}`,
    `Provider: <code>${esc(key.provider || "google")}</code>`,
    `کلید: <code>${esc(key.api_key)}</code>`,
    `وضعیت: ${key.enabled ? "✅ فعال" : "⛔ غیرفعال"}`,
    `مصرف امروز روی همه‌ی مدل‌ها: <code>${dayUsedTotal}</code>`,
    `تعداد مدل‌های در cooldown: <code>${cooldownModels}</code>`,
  ];

  const rows = [
    [
      btn(key.enabled ? "⏸ غیرفعال کن" : "▶️ فعال کن", "kt", key.id, key.enabled ? 0 : 1),
      btn("✏️ نام", "kn", key.id),
    ],
    [btn("🔄 ریست cooldown", "kc", key.id), btn("👁 نمایش کلید", "kv", key.id)],
    [btn("🗑 حذف", "kx", key.id)],
    navRow("kl:0"),
  ];
  return view(lines.join("\n"), kb(...rows));
}

export function keyDeleteConfirmView(key) {
  if (!key) return view(`❌ کلید پیدا نشد.`, kb(navRow("kl:0")));
  const text = [
    `⚠️ <b>تأیید حذف کلید</b>`,
    `کلید <b>#${key.id}</b> (${esc(key.label || "-")}) حذف می‌شه.`,
    `مطمئنی؟`,
  ].join("\n");
  return view(text, kb([btn("✅ بله، حذف شود", "kxy", key.id), btn("✖️ انصراف", "kd", key.id)]));
}

export function keyRevealView(key) {
  if (!key) return view(`❌ کلید پیدا نشد.`, kb([btn("🗑 حذف این پیام", "dm")]));
  // <tg-spoiler> نباید داخل <code> باشد (محدودیت تلگرام)
  const text = [
    `🔑 <b>کلید #${key.id}</b> (${esc(key.label || "-")})`,
    `<tg-spoiler>${esc(key.api_key)}</tg-spoiler>`,
    ``,
    `⚠️ بعد از استفاده حذف کن.`,
  ].join("\n");
  return view(text, kb([btn("🗑 حذف این پیام", "dm")]));
}

export function logsView({ logs, filter = "a", limit = 10, offset = 0, hasNext = false }) {
  const filterLabels = [
    ["a", "همه"],
    ["e", "❌ خطا"],
    ["s", "✅ موفق"],
  ];
  const rows = [
    filterLabels.map(([f, lbl]) => btn(`${f === filter ? "• " : ""}${lbl}`, "lg", f, limit, 0)),
    [10, 25].map((lim) => btn(`${lim === limit ? "• " : ""}${lim} تایی`, "lg", filter, lim, 0)),
    [
      offset > 0 ? btn("◀️ قبلی", "lg", filter, limit, Math.max(0, offset - limit)) : btn("▪️", "noop"),
      btn("🔄", "lg", filter, limit, offset),
      hasNext ? btn("بعدی ▶️", "lg", filter, limit, offset + limit) : btn("▪️", "noop"),
    ],
    navRow("h"),
  ];

  const lines = [`📜 <b>لاگ‌ها</b> (${filter === "e" ? "خطا" : filter === "s" ? "موفق" : "همه"} · صفحه ${Math.floor(offset / limit) + 1})`, ``];
  if (!logs.length) {
    lines.push(`لاگی در این فیلتر ثبت نشده.`);
  } else {
    for (const l of logs) {
      const time = new Date(l.ts).toLocaleTimeString("en-GB", { timeZone: "Asia/Tehran" });
      const icon = l.status === "success" ? "✅" : "❌";
      const extra = l.status === "success" ? ` · ${l.total_tokens ?? "?"} tok · ${l.latency_ms ?? "?"}ms` : "";
      lines.push(`${icon} ${time} <code>${esc(l.model_name || "-")}</code>/${esc(l.key_label || "-")} · HTTP ${l.http_status ?? "-"}${extra}`);
      if (l.status !== "success" && l.error_message) {
        lines.push(`  ${esc(clip(prettyUpstreamError(l.error_message), 120))}`);
      }
    }
  }
  return view(lines.join("\n"), kb(...rows));
}

export function statsView(stats, hours = 24) {
  const t = stats?.totals || {};
  const byModel = stats?.by_model || [];
  const reqs = t.requests || 0;
  const ok = t.successes || 0;
  const err = t.errors || 0;
  const avgLat = t.avg_latency_ms ? `${Math.round(t.avg_latency_ms)}ms` : "—";

  const lines = [
    `📈 <b>آمار ${hours === 168 ? "۷ روز" : `${hours} ساعت`} اخیر</b>`,
    `درخواست‌ها: <code>${reqs}</code> (✅ ${ok} / ❌ ${err})`,
    `توکن‌ها: <code>${(t.total_tokens || 0).toLocaleString("en-US")}</code> (in ${t.prompt_tokens || 0} · out ${t.completion_tokens || 0})`,
    `میانگین latency: <code>${avgLat}</code>`,
  ];
  if (byModel.length) {
    lines.push(``, `<b>به‌تفکیک مدل:</b>`);
    for (const m of byModel) {
      const pct = m.requests ? Math.round(((m.successes || 0) / m.requests) * 100) : 0;
      lines.push(
        `<code>${esc(clip(m.model_name || "-", 26))}</code>  ${bar(m.successes || 0, m.requests || 0)} ${pct}% (${m.requests})`
      );
    }
  }

  const chips = [
    [1, "1h"],
    [6, "6h"],
    [24, "24h"],
    [168, "7d"],
  ].map(([h, lbl]) => btn(`${h === hours ? "• " : ""}${lbl}`, "sx", h));

  return view(lines.join("\n"), kb(chips, navRow("h")));
}

export function toolsView() {
  const text = [
    `🛠 <b>ابزارهای مدیریتی</b>`,
    `کارهای عمومی و نگهداری روتر:`,
  ].join("\n");
  const markup = kb(
    [btn("🌱 Seed اولیه", "tl", "seed"), btn("🔄 ریست همه‌ی cooldownها", "tl", "rc")],
    [btn("📋 ثبت منوی دستورات", "tl", "cmds"), btn("🔗 وضعیت Webhook", "tl", "wh")],
    navRow("h")
  );
  return view(text, markup);
}

export function seedConfirmView() {
  const text = [
    `⚠️ <b>تأیید Seed اولیه</b>`,
    `مدل‌ها و کلیدهای پیش‌فرض در DB upsert می‌شن.`,
    `⚠️ توجه: مقادیر <code>rpm</code>، <code>rpd</code> و <code>order</code> مدل‌های هم‌نامِ seed بازنویسی می‌شن.`,
    `ادامه بدیم؟`,
  ].join("\n");
  return view(text, kb([btn("✅ بله، اجرا کن", "tl", "seedy"), btn("✖️ انصراف", "tl")]));
}

export function webhookInfoView(info) {
  const r = info?.result || {};
  const lines = [
    `🔗 <b>وضعیت Webhook</b>`,
    `URL: <code>${esc(r.url || "(تنظیم نشده)")}</code>`,
    `Pending updates: <code>${r.pending_update_count ?? 0}</code>`,
    `Max connections: <code>${r.max_connections ?? "-"}</code>`,
  ];
  if (r.last_error_date) {
    const dt = new Date(r.last_error_date * 1000).toLocaleString("en-GB", { timeZone: "Asia/Tehran" });
    lines.push(`آخرین خطا (${esc(dt)}): <code>${esc(clip(r.last_error_message || "", 200))}</code>`);
  } else {
    lines.push(`آخرین خطا: —`);
  }
  return view(lines.join("\n"), kb([btn("🔄 بررسی مجدد", "tl", "wh")], navRow("tl")));
}

// آداپتورهای مشترک با حالت Rich
export function managerView({ status, kind = "chat", page = 0 }) {
  const models = (status?.models || []).map((m) => ({ ...m, order_num: m.order }));
  return modelsListView(models, kind, page);
}

export const keyScreen = (keys, status, id, page = 0, from) =>
  from === "l" ? keysListView(keys, page) : keyDetailView(keys.find((k) => k.id === id), status);

// ---------------------------------------------------------------------------
// Wizard Step Views (منتقل‌شده از wizard.js)
// ---------------------------------------------------------------------------

export function modelWizardKindView(warn) {
  const text = [
    `➕ <b>افزودن مدل — قدم ۱ از ۵</b>`,
    warn ? `\n⚠️ <b>${esc(warn)}</b>\n` : ``,
    `نوع مدل را انتخاب کن:`,
  ]
    .filter(Boolean)
    .join("\n");
  const markup = kb(
    [btn("💬 چت (Text & Vision)", "w", "k", "chat")],
    [btn("🔊 TTS (متن به گفتار)", "w", "k", "tts")],
    [btn("🧮 Embedding (امبدینگ)", "w", "k", "embedding")],
    [btn("✖️ انصراف", "x")]
  );
  return view(text, markup);
}

export function modelWizardProviderView(kind, warn) {
  const text = [
    `➕ <b>افزودن مدل — قدم ۲ از ۵</b>`,
    `نوع: <b>${esc(kind)}</b>`,
    warn ? `\n⚠️ <b>${esc(warn)}</b>` : ``,
    `ارائه‌دهنده (Provider) را انتخاب کن:`,
  ]
    .filter(Boolean)
    .join("\n");
  const markup = kb(
    [btn("Google AI Studio", "w", "p", "google"), btn("OpenRouter", "w", "p", "openrouter")],
    [btn("✖️ انصراف", "x")]
  );
  return view(text, markup);
}

export function modelWizardNameView(kind, provider, warn) {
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
    warn ? `\n⚠️ <b>${esc(warn)}</b>` : ``,
    ``,
    `نام دقیق مدل را ارسال کن:`,
    `مثال: <code>${example}</code>`,
  ]
    .filter((l, idx) => l !== "" || idx === 3 || !warn)
    .join("\n");
  return view(text, kb([btn("✖️ انصراف", "x")]));
}

export function modelWizardLimitsView(d, warn) {
  const text = [
    `➕ <b>افزودن مدل — قدم ۴ از ۵</b>`,
    `مدل: <code>${esc(d.name)}</code>`,
    warn ? `\n⚠️ <b>${esc(warn)}</b>` : ``,
    ``,
    `حد مجاز (rpm rpd) را انتخاب کن یا متنی بفرست (مثلاً <code>5 20</code>):`,
  ]
    .filter((l, idx) => l !== "" || idx === 3 || !warn)
    .join("\n");

  const markup = kb(
    [btn("5 rpm · 20 rpd", "w", "l", "5", "20")],
    [btn("10 rpm · 100 rpd", "w", "l", "10", "100")],
    [btn("20 rpm · 200 rpd", "w", "l", "20", "200")],
    [btn("✖️ انصراف", "x")]
  );
  return view(text, markup);
}

export function modelWizardThinkingView(d, warn) {
  const text = [
    `➕ <b>افزودن مدل — قدم ۵ از ۵</b>`,
    `مدل: <code>${esc(d.name)}</code> · rpm: ${d.rpm} · rpd: ${d.rpd}`,
    warn ? `\n⚠️ <b>${esc(warn)}</b>` : ``,
    ``,
    `سطوح پشتیبانی‌شده‌ی Thinking را انتخاب کن:`,
  ]
    .filter((l, idx) => l !== "" || idx === 3 || !warn)
    .join("\n");

  const markup = kb(
    [btn("minimal → high (پیش‌فرض high)", "w", "th", "std_high")],
    [btn("minimal → high (پیش‌فرض medium)", "w", "th", "std_med")],
    [btn("بدون Thinking", "w", "th", "none")],
    [btn("✖️ انصراف", "x")]
  );
  return view(text, markup);
}

export function modelWizardConfirmView(d, warn) {
  const levels = d.levels || [];
  const text = [
    `➕ <b>تأیید نهایی افزودن مدل</b>`,
    `━━━━━━━━━━━━━━`,
    warn ? `⚠️ <b>${esc(warn)}</b>` : null,
    `نام: <code>${esc(d.name)}</code>`,
    `نوع: <b>${esc(d.kind)}</b> · Provider: <b>${esc(d.provider)}</b>`,
    `حدود: <b>rpm ${d.rpm}</b> · <b>rpd ${d.rpd}</b>`,
    `Thinking: ${levels.length ? esc(levels.join(", ")) : "(ندارد)"} — پیش‌فرض: <code>${esc(d.defaultThinking || "-")}</code>`,
    ``,
    `آیا ذخیره شود؟`,
  ]
    .filter((l) => l !== null)
    .join("\n");

  const markup = kb(
    [btn("✅ ثبت نهایی", "w", "c")],
    [btn("✖️ انصراف", "x")]
  );
  return view(text, markup);
}

export function keyWizardStartView(warn) {
  const text = [
    `🔑 <b>افزودن کلید جدید</b>`,
    warn ? `\n⚠️ <b>${esc(warn)}</b>\n` : null,
    `کلید(ها) را بفرست — هر خط یک کلید.`,
    `Provider بر اساس پیشوند (AIza / AQ. → Google، sk-or- → OpenRouter) خودکار تشخیص داده می‌شود.`,
  ]
    .filter((l) => l !== null)
    .join("\n");
  return view(text, kb([btn("✖️ انصراف", "x")]));
}

export function keyWizardAskProviderView(rawKey, warn) {
  const text = [
    `🔑 <b>انتخاب Provider</b>`,
    warn ? `\n⚠️ <b>${esc(warn)}</b>\n` : null,
    `ارائه‌دهنده‌ی کلید <code>${esc(clip(rawKey, 12))}...</code> تشخیص داده نشد.`,
    `کدام را تنظیم کنیم؟`,
  ]
    .filter((l) => l !== null)
    .join("\n");
  const markup = kb(
    [btn("Google AI Studio", "ak", "p", "google"), btn("OpenRouter", "ak", "p", "openrouter")],
    [btn("✖️ انصراف", "x")]
  );
  return view(text, markup);
}

export function keyWizardDoneView(added, warn) {
  const addedMask = added
    .map((a) => `• <code>${esc(a.label)}</code> [${esc(a.provider)}] — <code>${esc(a.masked)}</code>`)
    .join("\n");
  const header =
    added.length === 1
      ? `✅ <b>۱ کلید با موفقیت اضافه شد</b>`
      : `✅ <b>${added.length} کلید با موفقیت اضافه شد</b>`;
  return view(
    [header, warn ? `⚠️ <b>${esc(warn)}</b>` : null, ``, addedMask].filter((l) => l !== null).join("\n"),
    kb([btn("🔑 کلیدها", "kl", 0)], navRow("h"))
  );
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
