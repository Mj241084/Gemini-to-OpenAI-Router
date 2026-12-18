import { clip, bar, heat, fmtDur, KIND_ICON, MODE_LABEL } from "./kit.js";
import {
  cat,
  b,
  code,
  mark,
  h2,
  h3,
  h4,
  p,
  footer,
  ul,
  quote,
  details,
  table,
  btnR,
  row,
  richView,
  nl2br,
} from "./richKit.js";
import {
  KIND_CODE,
  CODE_KIND,
  MODE_CODE,
  CODE_MODE,
  PAGE_SIZE,
  keyReady,
  isModelAvailable,
  modelBadge,
  sortedModels,
  todayUsage,
} from "./derive.js";
import { prettyUpstreamError } from "./alerts.js";

export * from "./views.js"; // شبکه‌ی ایمنی (keyRevealView و سایر موارد مشترک)

const nav = (back) => row([btnR("◀ برگشت", back, { style: "link" }), btnR("🏠 منو", "h", { style: "link" })]);
const notFound = (back) => richView(h3("❌ پیدا نشد"), nav(back));

const keyLine = (k) => {
  const label = k.label || `#${k.id}`;
  if (!k.enabled) return cat("⚪ ", label, " — غیرفعال");
  if (k.cooling_down) return cat("🔴 ", label, ` — cooldown ${fmtDur(k.cooldown_remaining_sec)}`);
  const r = Math.max(k.minute_used / (k.minute_limit || 1), k.day_used / (k.day_limit || 1));
  return cat(
    heat(r, 1),
    " ",
    label,
    " ",
    code(`m ${bar(k.minute_used, k.minute_limit)} ${k.minute_used}/${k.minute_limit} · d ${bar(k.day_used, k.day_limit)} ${k.day_used}/${k.day_limit}`)
  );
};

// ---------------------------------------------------------------------------
// خانه
// ---------------------------------------------------------------------------

export function homeView(status, stats) {
  const models = status?.models || [];
  const enabled = models.filter((m) => m.enabled);
  const availChat = enabled.filter((m) => (m.kind || "chat") === "chat").filter(isModelAvailable);
  const keyMap = new Map();
  for (const m of models) for (const k of m.keys || []) if (!keyMap.has(k.id)) keyMap.set(k.id, k);
  const keysOn = [...keyMap.values()].filter((k) => k.enabled).length;

  let icon = "🟢",
    label = "سالم";
  if (availChat.length === 0) {
    icon = "🔴";
    label = enabled.length ? "هیچ مدل چتی در دسترس نیست" : "هیچ مدلی فعال نیست";
  } else if (enabled.filter(isModelAvailable).length < enabled.length) {
    icon = "🟡";
    label = "ناپایدار — بعضی مدل‌ها محدودند";
  }

  const t = stats?.totals || {};
  const reqs = t.requests || 0;
  const okPct = reqs ? Math.round(((t.successes || 0) / reqs) * 100) : 100;
  const broken = models.filter((m) => m.circuit_breaker?.unavailable);

  return richView(
    h2("🤖 Gemini Router"),
    p(icon, " ", b(label)),
    table({
      rows: [
        ["📦 مدل فعال", `${enabled.length} از ${models.length}`],
        ["🔑 کلید فعال", keysOn],
        ["📈 درخواست ۲۴ ساعت", reqs ? `${reqs.toLocaleString("en-US")} · ✅ ${okPct}%` : "—"],
        ["⏱ میانگین تأخیر", t.avg_latency_ms ? `${Math.round(t.avg_latency_ms)}ms` : "—"],
        ["🕛 ریست سهمیه", `${fmtDur(status?.next_daily_reset_in_sec || 0)} دیگر`],
      ],
    }),
    broken.length
      ? quote(
          p(
            "⏸ مدار قطع: ",
            broken.flatMap((m, i) => [
              i ? "، " : "",
              code(m.name),
              ` (${fmtDur(m.circuit_breaker.unavailable_remaining_sec)})`,
            ])
          )
        )
      : "",
    row([btnR("📦 مدل‌ها", "m:c:a:0:0", { style: "primary" }), btnR("🔑 کلیدها", "kl:0")]),
    row([btnR("📊 وضعیت", "st"), btnR("📜 لاگ‌ها", "lg:a:10:0"), btnR("📈 آمار", "sx:24")]),
    row([btnR("🛠 ابزارها", "tl", { style: "link" })])
  );
}

// ---------------------------------------------------------------------------
// وضعیت
// ---------------------------------------------------------------------------

export function statusView(status) {
  const models = status?.models || [];
  const blocks = [
    h2("📊 وضعیت"),
    p("🕛 ریست سهمیه‌ی روزانه: ", b(fmtDur(status?.next_daily_reset_in_sec || 0)), " دیگر"),
  ];
  if (!models.length) blocks.push(p("هیچ مدلی ثبت نشده. از «🛠 ابزارها» یا «➕ مدل جدید» شروع کن."));
  for (const kind of ["chat", "tts", "embedding"]) {
    const list = sortedModels(status, kind, "auto");
    if (!list.length) continue;
    blocks.push(h4(`${KIND_ICON[kind]} ${kind}`));
    blocks.push(
      table({
        head: ["مدل", "وضعیت", "کلید", "امروز"],
        align: [null, "center", "center", "center"],
        rows: list.map((m) => {
          const ks = (m.keys || []).filter((k) => k.enabled);
          const u = todayUsage(m),
            cbk = m.circuit_breaker || {};
          return [
            code(m.name),
            cbk.unavailable ? `⏸ ${fmtDur(cbk.unavailable_remaining_sec)}` : modelBadge(m),
            `${ks.filter(keyReady).length}/${ks.length}`,
            `${u.used}/${u.cap}`,
          ];
        }),
      })
    );
  }
  const perModel = models
    .filter((m) => (m.keys || []).length)
    .map((m) => cat(p(b(m.name)), ul(m.keys.map(keyLine))));
  if (perModel.length) blocks.push(details("🔑 جزئیات کلیدها", cat(...perModel)));
  blocks.push(row([btnR("🔄 به‌روزرسانی", "st", { style: "primary" }), btnR("🏠 منو", "h", { style: "link" })]));
  return richView(...blocks);
}

// ---------------------------------------------------------------------------
// مدیر مدل‌ها
// ---------------------------------------------------------------------------

const KIND_TABS = [
  ["chat", "💬 Chat"],
  ["tts", "🔊 TTS"],
  ["embedding", "🧮 Embed"],
];

export function managerView({ status, kind = "chat", mode = "auto", sel = 0, page = 0 }) {
  const effMode = kind === "chat" ? mode : "auto";
  const list = sortedModels(status, kind, effMode);
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const selIdx = sel ? list.findIndex((m) => m.id === sel) : -1;
  const cur = selIdx >= 0 ? Math.floor(selIdx / PAGE_SIZE) : Math.min(Math.max(0, page), pages - 1);
  const slice = list.slice(cur * PAGE_SIZE, (cur + 1) * PAGE_SIZE);
  const selected = selIdx >= 0 ? list[selIdx] : null;
  const kc = KIND_CODE[kind],
    mc = MODE_CODE[effMode];
  const at = (s, pg, act) => ["m", kc, mc, s, pg, ...(act ? [act] : [])];
  const counts = Object.fromEntries(
    KIND_TABS.map(([k]) => [k, (status?.models || []).filter((m) => (m.kind || "chat") === k).length])
  );

  const rows = slice.map((m, i) => {
    const ks = (m.keys || []).filter((k) => k.enabled);
    const u = todayUsage(m),
      cbk = m.circuit_breaker || {};
    const name = code(m.name);
    return [
      cur * PAGE_SIZE + i + 1,
      m.id === sel ? mark(name) : name,
      cbk.unavailable ? `⏸ ${fmtDur(cbk.unavailable_remaining_sec)}` : modelBadge(m),
      `${ks.filter(keyReady).length}/${ks.length}`,
      `${u.used}/${u.cap}`,
    ];
  });

  const isFirst = selIdx === 0,
    isLast = selIdx === list.length - 1;
  const pos = selIdx + 1; // موقعیت ۱‌مبنا
  const actions = selected
    ? [
        row([
          selected.enabled
            ? btnR("⏸ غیرفعال", at(sel, cur, "off"))
            : btnR("▶️ فعال کن", at(sel, cur, "on"), { style: "success" }),
          btnR("⚙️ تنظیمات", ["md", sel, mc]),
          btnR("🗑 حذف", ["mx", sel, kc, mc], { style: "danger" }),
        ]),
        row([
          btnR("⤒ اول", at(sel, cur, "p1"), { disabled: isFirst }),
          btnR("▲ بالا", at(sel, cur, `p${pos - 1}`), { disabled: isFirst }),
          btnR("▼ پایین", at(sel, cur, `p${pos + 1}`), { disabled: isLast }),
          btnR("⤓ آخر", at(sel, cur, `p${list.length}`), { disabled: isLast }),
        ]),
      ]
    : [];

  return richView(
    h3(`📦 مدل‌ها — ${KIND_ICON[kind] || "💬"} ${kind}`),
    p("ترتیب: ", b(MODE_LABEL[effMode]), " — بالاتر = زودتر امتحان می‌شه"),
    row(
      KIND_TABS.map(([k, l]) =>
        btnR(`${l} ${counts[k]}`, ["m", KIND_CODE[k], "a", 0, 0], {
          style: k === kind ? "primary" : "link",
        })
      )
    ),
    kind === "chat"
      ? row(
          [
            ["auto", "🤖 Auto"],
            ["fast", "⚡ Fast"],
            ["stable", "🛡 Stable"],
          ].map(([m, l]) =>
            btnR(l, ["m", kc, MODE_CODE[m], 0, 0], { style: m === effMode ? "primary" : "link" })
          )
        )
      : "",
    list.length
      ? table({
          head: ["#", "مدل", "وضعیت", "کلید", "امروز"],
          rows,
          align: ["center", null, "center", "center", "center"],
        })
      : p("مدلی از این نوع ثبت نشده."),
    selected
      ? p(
          "👉 ",
          b(selected.name),
          " · ",
          selected.provider || "google",
          " · rpm ",
          code(selected.rpm),
          " · rpd ",
          code(selected.rpd),
          selected.default_thinking && kind === "chat" ? [" · thinking ", code(selected.default_thinking)] : ""
        )
      : list.length
      ? footer("یک شماره را انتخاب کن تا بتونی مدل را فعال/غیرفعال، جابه‌جا یا حذف کنی.")
      : "",
    row(
      slice.map((m, i) =>
        btnR(String(cur * PAGE_SIZE + i + 1), at(m.id === sel ? 0 : m.id, cur), {
          style: m.id === sel ? "primary" : undefined,
        })
      )
    ),
    pages > 1
      ? row([
          cur > 0 ? btnR("◀ قبلی", at(0, cur - 1), { style: "link" }) : null,
          cur < pages - 1 ? btnR("بعدی ▶", at(0, cur + 1), { style: "link" }) : null,
        ])
      : "",
    ...actions,
    row([btnR("➕ مدل جدید", "w:s"), btnR("🏠 منو", "h", { style: "link" })])
  );
}

// ---------------------------------------------------------------------------
// تنظیمات مدل، حدها، thinking، حذف
// ---------------------------------------------------------------------------

export function modelView(status, model, mode = "auto") {
  if (!model) return notFound("m:c:a:0:0");
  const kind = model.kind || "chat",
    kc = KIND_CODE[kind],
    mc = MODE_CODE[mode] || "a";
  const sm = (status?.models || []).find((m) => m.id === model.id);
  const cbk = sm?.circuit_breaker || {},
    keys = sm?.keys || [];
  const posIn = (md) => {
    const l = sortedModels(status, kind, md);
    return `${l.findIndex((m) => m.id === model.id) + 1}/${l.length}`;
  };
  const levels = model.thinking_levels || [];
  const canReset = cbk.unavailable || keys.some((k) => k.cooling_down);
  return richView(
    h3(`${KIND_ICON[kind] || "💬"} ${model.name}`),
    table({
      rows: [
        ["وضعیت", model.enabled ? "✅ فعال" : "⛔ غیرفعال"],
        ["Provider", model.provider || "google"],
        [
          "جایگاه",
          kind === "chat" ? `Auto ${posIn("auto")} · Fast ${posIn("fast")} · Stable ${posIn("stable")}` : posIn("auto"),
        ],
        ["حد مجاز", cat("rpm ", code(model.rpm), " · rpd ", code(model.rpd))],
        ...(levels.length ? [["Thinking", cat(levels.join(" · "), " — پیش‌فرض ", code(model.default_thinking ?? "-"))]] : []),
        ...(cbk.unavailable ? [["مدار", `⏸ قطع — ${fmtDur(cbk.unavailable_remaining_sec)} دیگر`]] : []),
      ],
    }),
    keys.length ? details(`🔑 کلیدها (${keys.length})`, ul(keys.map(keyLine))) : "",
    row([
      model.enabled
        ? btnR("⏸ غیرفعال", ["mt", model.id, 0])
        : btnR("▶️ فعال کن", ["mt", model.id, 1], { style: "success" }),
      btnR("✏️ حدها", ["mr", model.id]),
    ]),
    row([
      levels.length ? btnR("🧠 Thinking", ["mth", model.id]) : null,
      canReset ? btnR("🔄 ریست مدار/cooldown", ["mb", model.id]) : null,
    ]),
    row([btnR("🗑 حذف", ["mx", model.id, kc, mc], { style: "danger" })]),
    nav(`m:${kc}:${mc}:${model.id}:0`)
  );
}

export function modelLimitsView(model) {
  if (!model) return notFound("m:c:a:0:0");
  const id = model.id;
  const lbl = (d) => (d > 0 ? `+${d}` : `−${Math.abs(d)}`); // U+2212 فقط برای نمایش؛ در data همون -5
  return richView(
    h3(`✏️ حد مجاز — ${model.name}`),
    table({
      rows: [
        ["rpm (در دقیقه)", b(model.rpm)],
        ["rpd (در روز)", b(model.rpd)],
      ],
    }),
    p("rpm"),
    row([-5, -1, 1, 5].map((d) => btnR(lbl(d), ["ms", id, "rpm", d]))),
    p("rpd"),
    row([-10, -1, 1, 10].map((d) => btnR(lbl(d), ["ms", id, "rpd", d]))),
    row([btnR("✏️ rpm دقیق", ["mv", id, "rpm"]), btnR("✏️ rpd دقیق", ["mv", id, "rpd"])]),
    nav(`md:${id}`)
  );
}

export function modelThinkingView(model) {
  if (!model) return notFound("m:c:a:0:0");
  return richView(
    h3(`🧠 Thinking پیش‌فرض — ${model.name}`),
    p("مقدار فعلی: ", code(model.default_thinking ?? "-")),
    row(
      (model.thinking_levels || []).map((lv) =>
        btnR(lv, ["mthv", model.id, lv], { style: lv === model.default_thinking ? "primary" : undefined })
      )
    ),
    nav(`md:${model.id}`)
  );
}

export function modelDeleteConfirmView(model, kc = "c", mc = "a") {
  if (!model) return notFound("m:c:a:0:0");
  return richView(
    h3("⚠️ حذف مدل"),
    p("مدل ", code(model.name), " و آمار مصرفش برای همیشه پاک می‌شه. مطمئنی؟"),
    row([
      btnR("✅ بله، حذف شود", ["mxy", model.id, kc, mc], { style: "danger" }),
      btnR("✖ انصراف", ["m", kc, mc, model.id, 0], { style: "link" }),
    ])
  );
}

// ---------------------------------------------------------------------------
// مدیر کلیدها
// ---------------------------------------------------------------------------

export function keysListView(keys, page = 0, sel = 0, status) {
  const usage = new Map(); // keyId → {day, cooling}
  for (const m of status?.models || [])
    for (const k of m.keys || []) {
      const u = usage.get(k.id) || { day: 0, cooling: 0 };
      u.day += k.day_used || 0;
      if (k.cooling_down) u.cooling++;
      usage.set(k.id, u);
    }
  const pages = Math.max(1, Math.ceil(keys.length / PAGE_SIZE));
  const selIdx = sel ? keys.findIndex((k) => k.id === sel) : -1;
  const cur = selIdx >= 0 ? Math.floor(selIdx / PAGE_SIZE) : Math.min(Math.max(0, page), pages - 1);
  const slice = keys.slice(cur * PAGE_SIZE, (cur + 1) * PAGE_SIZE);
  const selected = selIdx >= 0 ? keys[selIdx] : null;

  const rows = slice.map((k) => {
    const u = usage.get(k.id) || { day: 0, cooling: 0 };
    const name = code(k.label || "-");
    return [
      k.id,
      k.id === sel ? mark(name) : name,
      k.provider || "google",
      k.enabled ? "✅" : "⛔",
      u.day,
      u.cooling ? `🔴 ${u.cooling}` : "—",
    ];
  });

  return richView(
    h3(`🔑 کلیدها (${keys.length})`),
    keys.length
      ? table({
          head: ["#", "نام", "Provider", "وضعیت", "مصرف امروز", "cooldown"],
          rows,
          align: ["center", null, null, "center", "center", "center"],
        })
      : p("کلیدی ثبت نشده."),
    selected
      ? p("👉 ", b(selected.label || `#${selected.id}`), " · ", code(selected.api_key))
      : keys.length
      ? footer("یک شماره انتخاب کن تا بتونی کلید را مدیریت کنی.")
      : "",
    row(
      slice.map((k) =>
        btnR(String(k.id), ["kl", cur, k.id === sel ? 0 : k.id], {
          style: k.id === sel ? "primary" : undefined,
        })
      )
    ),
    pages > 1
      ? row([
          cur > 0 ? btnR("◀ قبلی", ["kl", cur - 1], { style: "link" }) : null,
          cur < pages - 1 ? btnR("بعدی ▶", ["kl", cur + 1], { style: "link" }) : null,
        ])
      : "",
    selected
      ? row([
          selected.enabled
            ? btnR("⏸ غیرفعال", ["kt", sel, 0, "l", cur])
            : btnR("▶️ فعال کن", ["kt", sel, 1, "l", cur], { style: "success" }),
          btnR("✏️ نام", ["kn", sel]),
          btnR("🔄 cooldown", ["kc", sel]),
        ])
      : "",
    selected ? row([btnR("👁 نمایش کلید", ["kv", sel]), btnR("🗑 حذف", ["kx", sel], { style: "danger" })]) : "",
    row([btnR("➕ کلید جدید", "ak:s"), btnR("🏠 منو", "h", { style: "link" })])
  );
}

export const keyScreen = (keys, status, id, page = 0) => keysListView(keys, page, id, status);

export function keyDeleteConfirmView(key) {
  if (!key) return notFound("kl:0");
  return richView(
    h3("⚠️ حذف کلید"),
    p("کلید ", b(`#${key.id}`), " (", code(key.label || "-"), ") حذف می‌شه. مطمئنی؟"),
    row([
      btnR("✅ بله، حذف شود", ["kxy", key.id], { style: "danger" }),
      btnR("✖ انصراف", ["kl", 0, key.id], { style: "link" }),
    ])
  );
}

// ---------------------------------------------------------------------------
// لاگ‌ها، آمار، ابزارها، ویزاردها
// ---------------------------------------------------------------------------

export function logsView({ logs = [], filter = "a", limit = 10, offset = 0, hasNext = false }) {
  const filterLabels = [
    ["a", "همه"],
    ["e", "❌ خطا"],
    ["s", "✅ موفق"],
  ];
  const filterTitle = filter === "e" ? "خطا" : filter === "s" ? "موفق" : "همه";
  const pageNum = Math.floor(offset / limit) + 1;

  const rows = logs.map((l) => {
    const time = new Date(l.ts).toLocaleTimeString("en-GB", { timeZone: "Asia/Tehran" });
    const result =
      l.status === "success"
        ? `✅ ${l.total_tokens ?? "?"} tok · ${l.latency_ms ?? "?"}ms`
        : `❌ ${clip(prettyUpstreamError(l.error_message || "error"), 60)}`;
    return [time, code(l.model_name || "-"), code(l.key_label || "-"), l.http_status ?? "-", result];
  });

  const errorDetails = logs
    .filter((l) => l.status !== "success" && l.error_message)
    .map((l) => {
      const time = new Date(l.ts).toLocaleTimeString("en-GB", { timeZone: "Asia/Tehran" });
      return cat(b(`${time} · ${l.model_name || "-"}`), " (", l.http_status ?? "-", "): ", nl2br(clip(prettyUpstreamError(l.error_message), 200)));
    });

  const nextLimit = limit === 10 ? 25 : 10;

  return richView(
    h3(`📜 لاگ‌ها (${filterTitle} · صفحه ${pageNum})`),
    row(
      filterLabels.map(([f, lbl]) =>
        btnR(lbl, ["lg", f, limit, 0], { style: f === filter ? "primary" : "link" })
      )
    ),
    logs.length
      ? table({
          head: ["زمان", "مدل", "کلید", "HTTP", "نتیجه"],
          rows,
          align: ["center", null, null, "center", null],
        })
      : p("لاگی در این فیلتر ثبت نشده."),
    errorDetails.length ? details("متن کامل خطاها", ul(errorDetails)) : "",
    row([
      btnR("◀ قبلی", ["lg", filter, limit, Math.max(0, offset - limit)], {
        style: "link",
        disabled: offset <= 0,
      }),
      btnR("🔄", ["lg", filter, limit, offset]),
      btnR("بعدی ▶", ["lg", filter, limit, offset + limit], {
        style: "link",
        disabled: !hasNext,
      }),
      btnR(`📄 ${nextLimit} تایی`, ["lg", filter, nextLimit, 0], { style: "link" }),
    ]),
    row([btnR("🏠 منو", "h", { style: "link" })])
  );
}

export function statsView(stats, hours = 24) {
  const t = stats?.totals || {};
  const byModel = stats?.by_model || [];
  const reqs = t.requests || 0;
  const ok = t.successes || 0;
  const err = t.errors || 0;
  const avgLat = t.avg_latency_ms ? `${Math.round(t.avg_latency_ms)}ms` : "—";

  const modelRows = byModel.map((m) => {
    const pct = m.requests ? Math.round(((m.successes || 0) / m.requests) * 100) : 0;
    return [
      code(m.model_name || "-"),
      m.requests || 0,
      code(`${bar(m.successes || 0, m.requests || 0, 6)} ${pct}%`),
      (m.total_tokens || 0).toLocaleString("en-US"),
    ];
  });

  return richView(
    h3(`📈 آمار ${hours === 168 ? "۷ روز" : `${hours} ساعت`} اخیر`),
    table({
      rows: [
        ["درخواست‌ها", code(`${reqs.toLocaleString("en-US")} (✅ ${ok} / ❌ ${err})`)],
        [
          "توکن‌ها",
          cat(
            code((t.total_tokens || 0).toLocaleString("en-US")),
            ` (in ${(t.prompt_tokens || 0).toLocaleString("en-US")} · out ${(t.completion_tokens || 0).toLocaleString("en-US")})`
          ),
        ],
        ["میانگین latency", code(avgLat)],
      ],
    }),
    byModel.length
      ? table({
          head: ["مدل", "درخواست", "موفق %", "توکن"],
          rows: modelRows,
          align: [null, "center", "center", "center"],
        })
      : p("در این بازه درخواستی ثبت نشده."),
    row(
      [
        [1, "1h"],
        [6, "6h"],
        [24, "24h"],
        [168, "7d"],
      ].map(([h, lbl]) => btnR(lbl, ["sx", h], { style: h === hours ? "primary" : "link" }))
    ),
    row([btnR("🏠 منو", "h", { style: "link" })])
  );
}

export function toolsView({ rich = true } = {}) {
  return richView(
    h3("🛠 ابزارها"),
    p("کارهای عمومی، نگهداری روتر و سوییچ رابط کاربری:"),
    row([btnR("🌱 Seed", "tl:seed"), btnR("🔄 ریست cooldownها", "tl:rc")]),
    row([btnR("📋 ثبت منوی دستورات", "tl:cmds"), btnR("🔗 Webhook", "tl:wh")]),
    row([btnR(`🎨 ${rich ? "رفتن به نمای کلاسیک" : "رفتن به Rich"}`, "tl:ui", { style: "link" })]),
    row([btnR("🏠 منو", "h", { style: "link" })])
  );
}

export function seedConfirmView() {
  return richView(
    h3("⚠️ Seed اولیه"),
    p("مدل‌ها و کلیدهای پیش‌فرض در DB upsert می‌شن. مقادیر ", code("rpm"), "، ", code("rpd"), " و ", code("order"), " مدل‌های هم‌نامِ seed بازنویسی می‌شن. ادامه بدیم؟"),
    row([btnR("✅ بله، اجرا کن", "tl:seedy", { style: "danger" }), btnR("✖ انصراف", "tl", { style: "link" })])
  );
}

export function webhookInfoView(info) {
  const r = info?.result || {};
  const errText = r.last_error_date
    ? `${new Date(r.last_error_date * 1000).toLocaleString("en-GB", { timeZone: "Asia/Tehran" })} — ${clip(
        r.last_error_message || "",
        200
      )}`
    : "—";
  return richView(
    h3("🔗 وضعیت Webhook"),
    table({
      rows: [
        ["URL", code(r.url || "(تنظیم نشده)")],
        ["Pending", r.pending_update_count ?? 0],
        ["Max connections", r.max_connections ?? "-"],
        ["آخرین خطا", errText],
      ],
    }),
    row([btnR("🔄 بررسی مجدد", "tl:wh", { style: "primary" })]),
    nav("tl")
  );
}

// ---------------------------------------------------------------------------
// ویوهای ویزارد (Rich)
// ---------------------------------------------------------------------------

export function modelWizardKindView(warn) {
  return richView(
    h3("➕ افزودن مدل — قدم ۱ از ۵"),
    warn ? quote(cat("⚠️ ", warn)) : "",
    p("نوع مدل را انتخاب کن:"),
    row([
      btnR("💬 چت", "w:k:chat", { style: "primary" }),
      btnR("🔊 TTS", "w:k:tts"),
      btnR("🧮 Embedding", "w:k:embedding"),
    ]),
    row([btnR("✖ انصراف", "x", { style: "link" })])
  );
}

export function modelWizardProviderView(kind, warn) {
  return richView(
    h3("➕ افزودن مدل — قدم ۲ از ۵"),
    p("نوع: ", b(kind)),
    warn ? quote(cat("⚠️ ", warn)) : "",
    p("ارائه‌دهنده (Provider) را انتخاب کن:"),
    row([btnR("Google AI Studio", "w:p:google", { style: "primary" }), btnR("OpenRouter", "w:p:openrouter")]),
    row([btnR("✖ انصراف", "x", { style: "link" })])
  );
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
  return richView(
    h3("➕ افزودن مدل — قدم ۳ از ۵"),
    p("نوع: ", b(kind), " · Provider: ", b(provider)),
    warn ? quote(cat("⚠️ ", warn)) : "",
    p("نام دقیق مدل را ارسال کن (مثال: ", code(example), "):"),
    row([btnR("✖ انصراف", "x", { style: "link" })])
  );
}

export function modelWizardLimitsView(d, warn) {
  return richView(
    h3("➕ افزودن مدل — قدم ۴ از ۵"),
    p("مدل: ", code(d.name)),
    warn ? quote(cat("⚠️ ", warn)) : "",
    p("حد مجاز (rpm rpd) را انتخاب کن یا متنی بفرست (مثلاً ", code("5 20"), "):"),
    row([btnR("5 rpm · 20 rpd", "w:l:5:20"), btnR("10 rpm · 100 rpd", "w:l:10:100"), btnR("20 rpm · 200 rpd", "w:l:20:200")]),
    row([btnR("✖ انصراف", "x", { style: "link" })])
  );
}

export function modelWizardThinkingView(d, warn) {
  return richView(
    h3("➕ افزودن مدل — قدم ۵ از ۵"),
    p("مدل: ", code(d.name), " · rpm ", code(d.rpm), " · rpd ", code(d.rpd)),
    warn ? quote(cat("⚠️ ", warn)) : "",
    p("سطوح پشتیبانی‌شده‌ی Thinking را انتخاب کن:"),
    row([btnR("minimal→high (پیش‌فرض high)", "w:th:std_high", { style: "primary" })]),
    row([btnR("minimal→high (پیش‌فرض med)", "w:th:std_med"), btnR("بدون Thinking", "w:th:none")]),
    row([btnR("✖ انصراف", "x", { style: "link" })])
  );
}

export function modelWizardConfirmView(d, warn) {
  const levels = d.levels || [];
  return richView(
    h3("➕ تأیید نهایی افزودن مدل"),
    warn ? quote(cat("⚠️ ", warn)) : "",
    table({
      rows: [
        ["نام", code(d.name)],
        ["نوع", b(d.kind)],
        ["Provider", b(d.provider)],
        ["حد مجاز", cat("rpm ", code(d.rpm), " · rpd ", code(d.rpd))],
        ["Thinking", cat(levels.length ? levels.join(" · ") : "(ندارد)", " — پیش‌فرض ", code(d.defaultThinking || "-"))],
      ],
    }),
    row([btnR("✅ ثبت نهایی", "w:c", { style: "success" }), btnR("✖ انصراف", "x", { style: "link" })])
  );
}

export function keyWizardStartView(warn) {
  return richView(
    h3("🔑 افزودن کلید جدید"),
    warn ? quote(cat("⚠️ ", warn)) : "",
    p("کلید(ها) را بفرست — هر خط یک کلید. Provider بر اساس پیشوند (AIza / AQ. → Google، sk-or- → OpenRouter) خودکار تشخیص داده می‌شه."),
    row([btnR("✖ انصراف", "x", { style: "link" })])
  );
}

export function keyWizardAskProviderView(rawKey, warn) {
  return richView(
    h3("🔑 انتخاب Provider"),
    warn ? quote(cat("⚠️ ", warn)) : "",
    p("ارائه‌دهنده‌ی کلید ", code(`${clip(rawKey, 12)}...`), " تشخیص داده نشد. کدام را تنظیم کنیم؟"),
    row([btnR("Google AI Studio", "ak:p:google", { style: "primary" }), btnR("OpenRouter", "ak:p:openrouter")]),
    row([btnR("✖ انصراف", "x", { style: "link" })])
  );
}

export function keyWizardDoneView(added, warn) {
  return richView(
    h3(added.length === 1 ? "✅ ۱ کلید با موفقیت اضافه شد" : `✅ ${added.length} کلید با موفقیت اضافه شد`),
    warn ? quote(cat("⚠️ ", warn)) : "",
    table({
      head: ["نام", "Provider", "کلید"],
      rows: added.map((a) => [code(a.label), a.provider, code(a.masked)]),
    }),
    row([btnR("🔑 کلیدها", "kl:0", { style: "primary" }), btnR("🏠 منو", "h", { style: "link" })])
  );
}

export function editNumView(model, field, warn) {
  return richView(
    h3(`✏️ ویرایش ${field} — ${model.name}`),
    warn ? quote(cat("⚠️ ", warn)) : "",
    p("عدد صحیح مثبت جدید برای ", code(field), " را بفرست:"),
    row([btnR("✖ انصراف", "x", { style: "link" })])
  );
}

export function renameKeyView(key, warn) {
  return richView(
    h3(`✏️ تغییر نام کلید #${key.id}`),
    warn ? quote(cat("⚠️ ", warn)) : "",
    p("نام جدید (label) را بفرست (مثلاً ", code("key-3"), "):"),
    row([btnR("✖ انصراف", "x", { style: "link" })])
  );
}
