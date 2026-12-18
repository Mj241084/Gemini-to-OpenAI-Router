import test from "node:test";
import assert from "node:assert/strict";
import { esc, clip, bar, heat, fmtDur, cb, btn, kb, fitText, view } from "../src/tg/kit.js";
import * as V from "../src/tg/views.js";
import { buildAlert, prettyUpstreamError } from "../src/tg/alerts.js";
import { detectProvider, parseLimits } from "../src/tg/wizard.js";

// Strip allowed Telegram HTML tags to detect raw unescaped '<' or '&'
function assertSafeTelegramHtml(html) {
  assert.ok(html.length <= 4096, `Message length ${html.length} exceeds 4096`);
  // Remove valid tags
  const stripped = html
    .replace(/<\/?(b|i|code|pre|a|blockquote|tg-spoiler)(\s+[^>]*)?>/gi, "")
    .replace(/&(amp|lt|gt|quot);/g, "");
  assert.equal(stripped.includes("<"), false, `Raw '<' found in HTML: ${stripped}`);
  assert.equal(stripped.includes("&"), false, `Raw '&' found in HTML: ${stripped}`);
}

function assertAllButtonsValid(replyMarkup) {
  if (!replyMarkup?.inline_keyboard) return;
  const enc = new TextEncoder();
  for (const row of replyMarkup.inline_keyboard) {
    assert.ok(Array.isArray(row) && row.length > 0, "Empty keyboard row");
    for (const button of row) {
      assert.ok(typeof button.text === "string" && button.text.length > 0, "Empty button text");
      assert.ok(typeof button.callback_data === "string", "Missing callback_data");
      const byteLen = enc.encode(button.callback_data).length;
      assert.ok(
        byteLen <= 64,
        `callback_data "${button.callback_data}" is ${byteLen} bytes (> 64)`
      );
    }
  }
}

function buildFixtures() {
  const models = [];
  for (let i = 1; i <= 20; i++) {
    models.push({
      id: i,
      name:
        i === 1
          ? "meta-llama/llama-3.3-70b-instruct:free"
          : i === 2
          ? "gemini-3.6-flash<script>&test"
          : `gemini-model-${i}`,
      provider: i === 1 ? "openrouter" : "google",
      kind: i <= 16 ? "chat" : i <= 18 ? "tts" : "embedding",
      order_num: i,
      order_fast: 21 - i,
      order_stable: i,
      rpm: 5,
      rpd: 20,
      thinking_levels: i <= 16 ? ["minimal", "low", "medium", "high"] : [],
      default_thinking: i <= 16 ? "high" : null,
      enabled: i !== 3,
      fail_streak: i === 4 ? 3 : 0,
      unavailable_until: i === 4 ? Date.now() + 90_000 : 0,
    });
  }

  const status = {
    server_time: new Date().toISOString(),
    day_window: "2026-12-18",
    next_daily_reset_in_sec: 15000,
    models: models.map((m) => ({
      id: m.id,
      name: m.name,
      provider: m.provider,
      kind: m.kind,
      order: m.order_num,
      order_fast: m.order_fast,
      order_stable: m.order_stable,
      enabled: m.enabled,
      rpm: m.rpm,
      rpd: m.rpd,
      thinking_levels: m.thinking_levels,
      default_thinking: m.default_thinking,
      circuit_breaker: {
        fail_streak: m.fail_streak,
        unavailable: m.unavailable_until > Date.now(),
        unavailable_remaining_sec:
          m.unavailable_until > Date.now() ? Math.ceil((m.unavailable_until - Date.now()) / 1000) : 0,
      },
      keys: [
        {
          id: 1,
          label: "key-1",
          enabled: true,
          minute_used: 1,
          minute_limit: m.rpm,
          day_used: 3,
          day_limit: m.rpd,
          cooling_down: false,
          cooldown_remaining_sec: 0,
        },
        {
          id: 2,
          label: "key-2&<test>",
          enabled: true,
          minute_used: 5,
          minute_limit: m.rpm,
          day_used: 20,
          day_limit: m.rpd,
          cooling_down: true,
          cooldown_remaining_sec: 42,
        },
      ],
    })),
  };

  const keys = [
    { id: 1, label: "key-1", provider: "google", enabled: true, api_key: "AIzaSy...1234" },
    { id: 2, label: "key-2&<test>", provider: "google", enabled: false, api_key: "AQ.abc...5678" },
    { id: 3, label: "or-1", provider: "openrouter", enabled: true, api_key: "sk-or-...9999" },
  ];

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
      { model_name: "meta-llama/llama-3.3-70b-instruct:free", requests: 40, successes: 38, errors: 2 },
      { model_name: "gemini-3.6-flash<script>&test", requests: 1200, successes: 1177, errors: 23 },
    ],
  };

  const logs = [
    {
      id: 10,
      ts: Date.now(),
      model_name: "meta-llama/llama-3.3-70b-instruct:free",
      key_label: "key-1",
      status: "error",
      http_status: 429,
      error_message: JSON.stringify({ error: { message: "Quota <exceeded> & blocked" } }),
    },
    {
      id: 9,
      ts: Date.now() - 5000,
      model_name: "gemini-model-5",
      key_label: "key-2&<test>",
      status: "success",
      http_status: 200,
      total_tokens: 512,
      latency_ms: 350,
    },
  ];

  return { models, status, keys, stats, logs };
}

test("kit: bar() and fmtDur() edge cases", () => {
  assert.equal(bar(0, 0), "▱▱▱▱▱▱▱▱");
  assert.equal(bar(0, 10), "▱▱▱▱▱▱▱▱");
  assert.equal(bar(10, 10), "▰▰▰▰▰▰▰▰");
  assert.equal(bar(20, 10), "▰▰▰▰▰▰▰▰");
  assert.equal(bar(5, 10, 4), "▰▰▱▱");

  assert.equal(fmtDur(0), "0s");
  assert.equal(fmtDur(-5), "0s");
  assert.equal(fmtDur(45), "45s");
  assert.equal(fmtDur(60), "1m");
  assert.equal(fmtDur(3661), "1h 1m");
});

test("kit: fitText cuts cleanly on newline boundary", () => {
  const line = "a".repeat(20);
  const text = Array(10).fill(line).join("\n"); // 209 chars
  const out = fitText(text, 50);
  assert.ok(out.length <= 52);
  assert.ok(out.endsWith("\n…"));
  const beforeEllipsis = out.slice(0, -2);
  assert.equal(beforeEllipsis.split("\n").every((l) => l === line), true);
});

test("kit: cb throws if > 64 bytes", () => {
  assert.throws(() => cb("x", "a".repeat(63)), /callback_data > 64 bytes/);
});

test("views: all views produce valid HTML (<=4096, no raw < or &) and valid buttons (<=64 bytes)", () => {
  const { models, status, keys, stats, logs } = buildFixtures();
  const viewsToCheck = [
    V.homeView(status, stats),
    V.statusView(status),
    V.statusView({ ...status, models: status.models.slice(0, 4) }),
    V.modelsListView(models, "chat", 0),
    V.modelsListView(models, "chat", 1),
    V.modelsListView(models, "tts", 0),
    V.modelsListView(models, "embedding", 0),
    V.modelView(status, models[0]),
    V.modelView(status, models[1]),
    V.modelView(status, models[3]),
    V.modelLimitsView(models[0]),
    V.modelThinkingView(models[0]),
    V.modelDeleteConfirmView(models[0]),
    V.priorityView({ models, kind: "chat", mode: "auto" }),
    V.priorityView({ models, kind: "chat", mode: "fast" }),
    V.priorityView({ models, kind: "chat", mode: "stable" }),
    V.priorityView({ models, kind: "tts", mode: "fast" }),
    V.keysListView(keys, 0),
    V.keyDetailView(keys[1], status),
    V.keyDeleteConfirmView(keys[1]),
    V.keyRevealView({ id: 2, label: "key-2&<test>", api_key: "AIzaSy<secret>&1234567890" }),
    V.logsView({ logs, filter: "a", limit: 10, offset: 0, hasNext: true }),
    V.statsView(stats, 24),
    V.toolsView(),
    V.seedConfirmView(),
    V.webhookInfoView({ result: { url: "https://example.com/webhook", pending_update_count: 0 } }),
  ];

  for (const v of viewsToCheck) {
    assertSafeTelegramHtml(v.text);
    assertAllButtonsValid(v.reply_markup);
  }
});

test("views: priorityView first row has no up/top, last row has no down/bottom, non-chat hides mode tabs", () => {
  const { models } = buildFixtures();
  const chatPr = V.priorityView({ models, kind: "chat", mode: "auto" });
  const rows = chatPr.reply_markup.inline_keyboard;
  // Row 0: mode tabs, Row 1: kind tabs, Row 2: first model, Row N-2: last model
  assert.equal(rows[0].length, 3);
  assert.equal(rows[0][0].callback_data, "pr:chat:auto");
  const firstModelRow = rows[2];
  assert.equal(firstModelRow[0].callback_data, "noop");
  assert.equal(firstModelRow[1].callback_data, "noop");
  assert.ok(firstModelRow[3].callback_data.startsWith("pm:"));

  const lastModelRow = rows[rows.length - 2]; // last before navRow
  assert.equal(lastModelRow[3].callback_data, "noop");
  assert.equal(lastModelRow[4].callback_data, "noop");
  assert.ok(lastModelRow[0].callback_data.startsWith("pm:"));

  // Non-chat hides mode tabs
  const ttsPr = V.priorityView({ models, kind: "tts", mode: "fast" });
  assert.equal(ttsPr.reply_markup.inline_keyboard[0][0].callback_data, "pr:chat:auto");
});

test("alerts: buildAlert escapes HTML and prefixes action callback_data with @", () => {
  const a = buildAlert({
    level: "error",
    title: "خطا <test> & alert",
    fields: [
      ["مسیر", "OpenAI-compat"],
      ["مدل", "m&<1>"],
    ],
    detail: JSON.stringify({ error: { message: "Bad <input> & value" } }),
    actions: [[["📊 وضعیت", "st"], ["📦 مدل", "md:1"]]],
  });
  assertSafeTelegramHtml(a.text);
  assertAllButtonsValid(a.reply_markup);
  assert.equal(a.reply_markup.inline_keyboard[0][0].callback_data, "@st");
  assert.equal(a.reply_markup.inline_keyboard[0][1].callback_data, "@md:1");
  assert.equal(prettyUpstreamError('{"error":{"message":"hello"}}'), "hello");
});

test("wizard parsers: detectProvider and parseLimits", () => {
  assert.equal(detectProvider("sk-or-v1-1234567890abcdef"), "openrouter");
  assert.equal(detectProvider("AIzaSyD-1234567890"), "google");
  assert.equal(detectProvider("AQ.1234567890abcdef"), "google");
  assert.equal(detectProvider("unknown-key-123"), null);

  assert.deepEqual(parseLimits("5 20"), { rpm: 5, rpd: 20 });
  assert.deepEqual(parseLimits("  10   100 "), { rpm: 10, rpd: 100 });
  assert.equal(parseLimits("0 20"), null);
  assert.equal(parseLimits("-1 20"), null);
  assert.equal(parseLimits("abc 20"), null);
  assert.equal(parseLimits("5"), null);
});
