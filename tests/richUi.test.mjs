import test from "node:test";
import assert from "node:assert/strict";
import { cb } from "../src/tg/kit.js";
import { KIND_CODE, MODE_CODE, sortedModels, todayUsage } from "../src/tg/derive.js";
import { btnR, row, richView, escR } from "../src/tg/richKit.js";
import * as RV from "../src/tg/richViews.js";
import * as CV from "../src/tg/views.js";
import { buildAlert } from "../src/tg/alerts.js";

const ALLOWED_TAGS = new Set([
  "p",
  "h2",
  "h3",
  "h4",
  "b",
  "i",
  "code",
  "mark",
  "footer",
  "hr",
  "ul",
  "li",
  "br",
  "table",
  "caption",
  "tr",
  "th",
  "td",
  "details",
  "summary",
  "blockquote",
  "tg-spoiler",
  "tg-button",
  "tg-button-row",
]);
const VOID_TAGS = new Set(["hr", "br"]);

function decodeAttr(s) {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&");
}

function assertWellFormed(html) {
  assert.equal(typeof html, "string");
  assert.ok([...html].length <= 32768, `Rich HTML length ${[...html].length} > 32768`);

  const stack = [];
  const tagRe = /<\/?([a-zA-Z0-9-]+)([^>]*)>/g;
  let match;
  let lastIdx = 0;

  while ((match = tagRe.exec(html)) !== null) {
    // Check text between tags for stray '<'
    const between = html.slice(lastIdx, match.index);
    assert.equal(between.includes("<"), false, `Unescaped '<' in text: ${between}`);
    lastIdx = tagRe.lastIndex;

    const full = match[0];
    const tag = match[1].toLowerCase();
    const isClose = full.startsWith("</");
    const isSelfClose = full.endsWith("/>");

    assert.ok(ALLOWED_TAGS.has(tag), `Disallowed tag <${tag}> in HTML`);

    if (VOID_TAGS.has(tag)) {
      assert.equal(isClose, false, `Void tag <${tag}> should not have closing tag`);
      continue;
    }

    if (isClose) {
      const top = stack.pop();
      assert.equal(top, tag, `Mismatched closing tag </${tag}>, expected </${top}>`);
    } else if (!isSelfClose) {
      stack.push(tag);
    }
  }
  const tail = html.slice(lastIdx);
  assert.equal(tail.includes("<"), false, `Unescaped '<' in tail: ${tail}`);
  assert.deepEqual(stack, [], `Unclosed tags left on stack: ${stack.join(", ")}`);

  // Check callback_data <= 64 bytes
  const enc = new TextEncoder();
  const dataRe = /<tg-button[^>]*\bdata="([^"]*)"/g;
  while ((match = dataRe.exec(html)) !== null) {
    const dataVal = decodeAttr(match[1]);
    const byteLen = enc.encode(dataVal).length;
    assert.ok(byteLen >= 1 && byteLen <= 64, `callback_data "${dataVal}" is ${byteLen} bytes`);
  }

  // Check every tg-button-row has 1..8 tg-buttons
  const rowRe = /<tg-button-row\b[^>]*>([\s\S]*?)<\/tg-button-row>/g;
  while ((match = rowRe.exec(html)) !== null) {
    const btnCount = (match[1].match(/<tg-button\b/g) || []).length;
    assert.ok(btnCount >= 1 && btnCount <= 8, `tg-button-row has ${btnCount} buttons (must be 1..8)`);
  }

  // Check table columns <= 20
  const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/g;
  while ((match = trRe.exec(html)) !== null) {
    const colCount = (match[1].match(/<(?:th|td)\b/g) || []).length;
    assert.ok(colCount <= 20, `table row has ${colCount} columns (> 20)`);
  }

  // Check approximate block count < 500
  const blocks = (html.match(/<(?:p|h\d|table|tr|li|tg-button-row|details|blockquote)\b/gi) || []).length;
  assert.ok(blocks < 500, `Block count ${blocks} >= 500`);
}

function buildRichFixtures() {
  const models = [];
  for (let i = 1; i <= 20; i++) {
    models.push({
      id: i,
      name:
        i === 1
          ? "meta-llama/llama-3.3-70b-instruct:free"
          : i === 2
          ? 'x<script>&"y'
          : `gemini-model-${i}`,
      provider: i === 1 ? "openrouter" : "google",
      kind: "chat",
      order: i,
      order_num: i,
      order_fast: 21 - i,
      order_stable: i,
      rpm: 5,
      rpd: 20,
      thinking_levels: ["minimal", "low", "medium", "high"],
      default_thinking: "high",
      enabled: i !== 3,
      circuit_breaker: {
        fail_streak: i === 4 ? 3 : 0,
        unavailable: i === 4,
        unavailable_remaining_sec: i === 4 ? 95 : 0,
      },
      keys: [1, 2, 3, 4, 5].map((kid) => ({
        id: kid,
        label: kid === 2 ? 'k<script>&"2' : `key-${kid}`,
        enabled: kid !== 5,
        minute_used: kid === 1 ? 1 : 5,
        minute_limit: 5,
        day_used: kid === 1 ? 3 : 20,
        day_limit: 20,
        cooling_down: kid === 3,
        cooldown_remaining_sec: kid === 3 ? 42 : 0,
      })),
    });
  }
  models.push({
    id: 21,
    name: "gemini-2.5-flash-preview-tts",
    provider: "google",
    kind: "tts",
    order: 1,
    order_num: 1,
    order_fast: 1,
    order_stable: 1,
    rpm: 5,
    rpd: 20,
    thinking_levels: [],
    default_thinking: null,
    enabled: true,
    circuit_breaker: { fail_streak: 0, unavailable: false, unavailable_remaining_sec: 0 },
    keys: [models[0].keys[0]],
  });
  models.push({
    id: 22,
    name: "gemini-embedding-2",
    provider: "google",
    kind: "embedding",
    order: 1,
    order_num: 1,
    order_fast: 1,
    order_stable: 1,
    rpm: 10,
    rpd: 100,
    thinking_levels: [],
    default_thinking: null,
    enabled: true,
    circuit_breaker: { fail_streak: 0, unavailable: false, unavailable_remaining_sec: 0 },
    keys: [models[0].keys[0]],
  });

  const keys = Array.from({ length: 12 }, (_, idx) => ({
    id: idx + 1,
    label: idx === 1 ? 'k<script>&"2' : `key-${idx + 1}`,
    provider: idx === 11 ? "openrouter" : "google",
    enabled: idx !== 4,
    api_key: idx === 11 ? "sk-or-...9999" : `AIzaSy...100${idx}`,
  }));

  const status = {
    server_time: new Date().toISOString(),
    day_window: "2026-12-18",
    next_daily_reset_in_sec: 15000,
    models,
  };

  const stats = {
    totals: {
      requests: 1240,
      successes: 1215,
      errors: 25,
      prompt_tokens: 100000,
      completion_tokens: 50000,
      total_tokens: 150000,
      avg_latency_ms: 420,
    },
    by_model: [
      { model_name: "meta-llama/llama-3.3-70b-instruct:free", requests: 40, successes: 38, errors: 2, total_tokens: 2000 },
      { model_name: 'x<script>&"y', requests: 1200, successes: 1177, errors: 23, total_tokens: 148000 },
    ],
  };

  const logs = [
    {
      id: 10,
      ts: Date.now(),
      model_name: "meta-llama/llama-3.3-70b-instruct:free",
      key_label: 'k<script>&"2',
      status: "error",
      http_status: 429,
      error_message: JSON.stringify({ error: { message: "Quota <b>exceeded</b> & blocked" } }),
    },
    {
      id: 9,
      ts: Date.now() - 5000,
      model_name: "gemini-model-5",
      key_label: "key-1",
      status: "success",
      http_status: 200,
      total_tokens: 512,
      latency_ms: 350,
    },
  ];

  return { models, keys, status, stats, logs };
}

test("richUi: all rich views are well-formed, under limits, and have valid callback_data", () => {
  const { models, keys, status, stats, logs } = buildRichFixtures();
  const views = [
    RV.homeView(status, stats),
    RV.statusView(status),
    RV.statusView({ ...status, models: [] }),
    RV.managerView({ status, kind: "chat", mode: "auto", sel: 0, page: 0 }),
    RV.managerView({ status, kind: "chat", mode: "auto", sel: 1, page: 0 }),
    RV.managerView({ status, kind: "chat", mode: "fast", sel: 5, page: 0 }),
    RV.managerView({ status, kind: "chat", mode: "stable", sel: 12, page: 0 }),
    RV.managerView({ status, kind: "chat", mode: "auto", sel: 20, page: 0 }),
    RV.managerView({ status, kind: "chat", mode: "auto", sel: 0, page: 1 }),
    RV.managerView({ status, kind: "tts", mode: "fast", sel: 21, page: 0 }),
    RV.managerView({ status, kind: "embedding", mode: "auto", sel: 0, page: 0 }),
    RV.modelView(status, models[0], "auto"),
    RV.modelView(status, models[3], "fast"),
    RV.modelLimitsView(models[0]),
    RV.modelThinkingView(models[0]),
    RV.modelDeleteConfirmView(models[0], "c", "a"),
    RV.keysListView(keys, 0, 0, status),
    RV.keysListView(keys, 0, 2, status),
    RV.keysListView(keys, 1, 10, status),
    RV.keyScreen(keys, status, 2, 0),
    RV.keyDeleteConfirmView(keys[1]),
    RV.logsView({ logs, filter: "a", limit: 10, offset: 0, hasNext: true }),
    RV.statsView(stats, 24),
    RV.toolsView({ rich: true }),
    RV.toolsView({ rich: false }),
    RV.seedConfirmView(),
    RV.webhookInfoView({ result: { url: "https://example.com/wh", pending_update_count: 1, max_connections: 40, last_error_date: 1700000000, last_error_message: "Err <test> & 1" } }),
    RV.modelWizardKindView(),
    RV.modelWizardProviderView("chat"),
    RV.modelWizardNameView("chat", "openrouter", "خطا <test>"),
    RV.modelWizardLimitsView({ name: "gemini-3.6-flash" }),
    RV.modelWizardThinkingView({ name: "gemini-3.6-flash", rpm: 5, rpd: 20 }),
    RV.modelWizardConfirmView({ name: "gemini-3.6-flash", kind: "chat", provider: "google", rpm: 5, rpd: 20, levels: ["minimal", "high"], defaultThinking: "high" }),
    RV.keyWizardStartView("هشدار & <warn>"),
    RV.keyWizardAskProviderView("custom-key-1234567890"),
    RV.keyWizardDoneView([{ label: "key-1", provider: "google", masked: "AIzaSy...1234" }]),
    RV.editNumView(models[0], "rpm", "خطا"),
    RV.renameKeyView(keys[0], "خطا"),
  ];

  for (const v of views) {
    assert.ok(v.rich, "Expected v.rich object");
    assert.equal(v.rich.skip_entity_detection, true);
    assertWellFormed(v.rich.html);
  }
});

test("richUi: HTML escaping protects against <script>, <b>, &, and quotes", () => {
  const { models, keys, status, stats, logs } = buildRichFixtures();
  const sHtml = RV.statusView(status).rich.html;
  assert.ok(sHtml.includes("&lt;script&gt;&amp;&quot;y"));
  assert.equal(sHtml.includes("<script"), false);
  assert.ok(sHtml.includes("k&lt;script&gt;&amp;&quot;2"));

  const lHtml = RV.logsView({ logs, filter: "a", limit: 10, offset: 0, hasNext: false }).rich.html;
  assert.ok(lHtml.includes("&lt;b&gt;exceeded&lt;/b&gt; &amp; blocked"));
  assert.equal(lHtml.includes("<b>exceeded</b>"), false);

  const a = buildAlert({
    level: "error",
    title: "Alert <test> & 1",
    fields: [["کلید", 'k<script>&"2']],
    detail: JSON.stringify({ error: { message: "Upstream <b>fail</b> & retry" } }),
    actions: [[["📊 وضعیت", "st"]]],
  });
  assertWellFormed(a.rich.html);
  assert.ok(a.rich.html.includes("&lt;b&gt;fail&lt;/b&gt; &amp; retry"));
  assert.equal(a.rich.html.includes("<b>fail</b>"), false);
  assert.ok(keys.length === 12 && stats.totals.requests > 0);
});

test("richUi: managerView selection, edge disabled buttons, mark, pagination, and tts mode hiding", () => {
  const { status } = buildRichFixtures();

  // sel = 0 -> no action rows, 8 number chips on page 0
  const noSel = RV.managerView({ status, kind: "chat", mode: "auto", sel: 0, page: 0 }).rich.html;
  assert.equal(noSel.includes("⚙️ تنظیمات"), false);
  assert.equal(noSel.includes("⤒ اول"), false);
  const firstRowChips = noSel.match(/data="m:c:a:[1-9]\d*:0"/g) || [];
  assert.equal(firstRowChips.length, 8);

  // First model selected -> ⤒ and ▲ are disabled
  const firstSel = RV.managerView({ status, kind: "chat", mode: "auto", sel: 1, page: 0 }).rich.html;
  assert.ok(firstSel.includes('<tg-button type="disabled">⤒ اول</tg-button>'));
  assert.ok(firstSel.includes('<tg-button type="disabled">▲ بالا</tg-button>'));
  assert.ok(firstSel.includes('<tg-button type="callback_data" data="m:c:a:1:0:p2">▼ پایین</tg-button>'));
  assert.ok(firstSel.includes("<mark><code>meta-llama/llama-3.3-70b-instruct:free</code></mark>"));

  // Last model (id=20) selected -> ▼ and ⤓ are disabled
  const lastSel = RV.managerView({ status, kind: "chat", mode: "auto", sel: 20, page: 0 }).rich.html;
  assert.ok(lastSel.includes('<tg-button type="disabled">▼ پایین</tg-button>'));
  assert.ok(lastSel.includes('<tg-button type="disabled">⤓ آخر</tg-button>'));
  assert.ok(lastSel.includes("<mark><code>gemini-model-20</code></mark>"));

  // Model 12 selected with page=0 -> auto switches to page 2 (indices 9..16)
  const midSel = RV.managerView({ status, kind: "chat", mode: "auto", sel: 12, page: 0 }).rich.html;
  assert.ok(midSel.includes("<mark><code>gemini-model-12</code></mark>"));
  assert.ok(midSel.includes('data="m:c:a:12:1:off"'));

  // Model 5 absolute move callbacks: ▲ p4, ▼ p6, ⤒ p1, ⤓ p20
  const m5 = RV.managerView({ status, kind: "chat", mode: "auto", sel: 5, page: 0 }).rich.html;
  assert.ok(m5.includes('data="m:c:a:5:0:p1"'));
  assert.ok(m5.includes('data="m:c:a:5:0:p4"'));
  assert.ok(m5.includes('data="m:c:a:5:0:p6"'));
  assert.ok(m5.includes('data="m:c:a:5:0:p20"'));

  // TTS kind has no mode selector row
  const ttsHtml = RV.managerView({ status, kind: "tts", mode: "fast", sel: 0, page: 0 }).rich.html;
  assert.equal(ttsHtml.includes("⚡ Fast"), false);
  assert.equal(ttsHtml.includes("🛡 Stable"), false);
});

test("richUi: buildAlert dual output, richView limit, btnR clip, cb byte limit, classic adapters", () => {
  const { status, keys } = buildRichFixtures();
  const alert = buildAlert({
    level: "warn",
    title: "Test",
    fields: [["مدل", "m1"]],
    detail: "err",
    actions: [[["وضعیت", "st"], ["مدل", "md:1"]]],
  });
  assert.ok(alert.text);
  assert.ok(alert.rich?.html);
  assertWellFormed(alert.rich.html);
  assert.ok(alert.reply_markup.inline_keyboard[0].every((b) => b.callback_data.startsWith("@")));
  assert.ok(alert.rich.html.includes('data="@st"'));
  assert.ok(alert.rich.html.includes('data="@md:1"'));

  assert.throws(() => richView("a".repeat(32769)), /exceeds 32768/);
  assert.throws(() => cb("x", "a".repeat(63)), /callback_data > 64 bytes/);

  const longBtn = btnR("x".repeat(80), "h").toString();
  const labelText = longBtn.replace(/<[^>]+>/g, "");
  assert.equal([...labelText].length, 32);

  // Classic adapters work without error
  const cm = CV.managerView({ status, kind: "chat", page: 0 });
  assert.ok(cm.text && cm.reply_markup);
  const ck1 = CV.keyScreen(keys, status, 1, 0);
  const ck2 = CV.keyScreen(keys, status, 1, 0, "l");
  assert.ok(ck1.text && ck2.text);

  // Sanity check derive helpers
  assert.equal(KIND_CODE.chat, "c");
  assert.equal(MODE_CODE.fast, "f");
  assert.equal(sortedModels(status, "tts", "fast").length, 1);
  assert.equal(todayUsage(status.models[0]).used, 63);
  assert.equal(escR('<"&>'), "&lt;&quot;&amp;&gt;");
  assert.equal(row([null, false]).toString(), "");
});
