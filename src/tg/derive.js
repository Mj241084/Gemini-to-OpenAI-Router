// توابع خالص مشتق‌سازی داده‌ی نمایش — مشترک بین views کلاسیک و Rich
export const KIND_CODE = { chat: "c", tts: "t", embedding: "e" };
export const CODE_KIND = { c: "chat", t: "tts", e: "embedding" };
export const MODE_CODE = { auto: "a", fast: "f", stable: "s" };
export const CODE_MODE = { a: "auto", f: "fast", s: "stable" };
export const PAGE_SIZE = 8; // = حداکثر دکمه‌ی یک ردیف tg-button-row

const MODE_COL = { auto: "order", fast: "order_fast", stable: "order_stable" }; // فیلدهای خروجی getStatus()

export const keyReady = (k) =>
  k.enabled && !k.cooling_down && k.minute_used < k.minute_limit && k.day_used < k.day_limit;
export const isModelAvailable = (m) =>
  !!m.enabled && !m.circuit_breaker?.unavailable && (m.keys || []).some(keyReady);
export const modelBadge = (m) =>
  !m.enabled ? "⛔" : m.circuit_breaker?.unavailable ? "⏸" : isModelAvailable(m) ? "🟢" : "🟡";

export function sortedModels(status, kind, mode = "auto") {
  const col = kind === "chat" ? MODE_COL[mode] || "order" : "order";
  return (status?.models || [])
    .filter((m) => (m.kind || "chat") === kind)
    .sort((a, b) => (a[col] ?? 100) - (b[col] ?? 100) || a.id - b.id);
}

export function todayUsage(m) {
  const ks = (m.keys || []).filter((k) => k.enabled);
  return {
    used: ks.reduce((s, k) => s + (k.day_used || 0), 0),
    cap: ks.reduce((s, k) => s + (k.day_limit || 0), 0),
  };
}
