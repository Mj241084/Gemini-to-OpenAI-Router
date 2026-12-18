import { SEED_MODELS, SEED_KEYS } from "../config.js";
import { esc } from "./kit.js";

function extractKv(args) {
  const positional = [];
  const kv = {};
  for (const a of args) {
    const m = a.match(/^([a-zA-Z_]+)=(.+)$/);
    if (m) kv[m[1]] = m[2];
    else positional.push(a);
  }
  return { positional, kv };
}

export async function cmdAddModel(stub, args) {
  const { positional, kv } = extractKv(args);
  const [name, order, rpm, rpd, levelsCsv, defaultThinking] = positional;
  if (!name || order === undefined || rpm === undefined || rpd === undefined) {
    return (
      "فرمت درست:\n<code>/addmodel &lt;name&gt; &lt;order&gt; &lt;rpm&gt; &lt;rpd&gt; [levels_csv|none] [default] [provider=openrouter] [kind=tts|embedding]</code>\n" +
      "مثال چت:\n<code>/addmodel gemini-4-flash 4 5 20 minimal,low,medium,high high</code>\n" +
      "مثال TTS (بدون reasoning، از همون /v1/chat/completions با modalities استفاده می‌شه):\n<code>/addmodel gemini-2.5-flash-preview-tts 20 5 20 none kind=tts</code>\n" +
      "مثال embedding:\n<code>/addmodel gemini-embedding-2 1 10 100 none kind=embedding</code>"
    );
  }
  const thinking_levels =
    levelsCsv === undefined
      ? undefined
      : levelsCsv === "none"
      ? []
      : levelsCsv.split(",").map((s) => s.trim()).filter(Boolean);
  const model = await stub.addModel({
    name,
    order: Number(order),
    rpm: Number(rpm),
    rpd: Number(rpd),
    thinking_levels,
    default_thinking: defaultThinking,
    provider: kv.provider,
    kind: kv.kind,
  });
  return `✅ مدل ثبت شد: <b>${esc(model.name)}</b> [${esc(model.provider)}/${esc(model.kind)}] | order=${model.order_num} | rpm=${model.rpm} | rpd=${model.rpd}`;
}

export async function cmdSetPrio(stub, args) {
  const [name, orderStr, mode = "auto"] = args;
  if (!name || !orderStr || Number.isNaN(Number(orderStr))) {
    return "فرمت درست:\n<code>/setprio &lt;name&gt; &lt;order&gt; [mode=auto|fast|stable]</code>\nمثال: <code>/setprio gemini-4-flash 1 fast</code>";
  }
  const orderVal = Number(orderStr);
  const normMode = mode.toLowerCase();
  const patch = {};
  if (normMode === "fast") patch.order_fast = orderVal;
  else if (normMode === "stable") patch.order_stable = orderVal;
  else patch.order = orderVal;

  await stub.updateModel(name, patch);
  return `✅ اولویت مدل <b>${esc(name)}</b> در حالت <b>${esc(normMode)}</b> به <b>${orderVal}</b> تغییر یافت.`;
}

export async function cmdAddKey(stub, args) {
  const { positional, kv } = extractKv(args);
  const [apiKey, ...labelParts] = positional;
  if (!apiKey) return "فرمت درست:\n<code>/addkey &lt;api_key&gt; [label] [provider=openrouter]</code>";
  const label = labelParts.join(" ") || undefined;
  const key = await stub.addKey({ api_key: apiKey, label, provider: kv.provider });
  return `✅ کلید ثبت شد: id=${key.id} [${esc(key.provider)}]${key.label ? ` label=${esc(key.label)}` : ""}`;
}

export async function cmdDelModel(stub, args) {
  const [name] = args;
  if (!name) return "فرمت درست:\n<code>/delmodel &lt;name&gt;</code>";
  const r = await stub.deleteModel(name);
  return r.deleted ? `🗑️ مدل «${esc(name)}» حذف شد.` : `مدلی به اسم «${esc(name)}» پیدا نشد.`;
}

export async function cmdDelKey(stub, args) {
  const [id] = args;
  if (!id || Number.isNaN(Number(id))) return "فرمت درست:\n<code>/delkey &lt;id&gt;</code>";
  await stub.deleteKey(Number(id));
  return `🗑️ کلید #${id} حذف شد.`;
}

export async function cmdToggleModel(stub, args, enable) {
  const [name] = args;
  if (!name) return `فرمت درست:\n<code>/${enable ? "enablemodel" : "disablemodel"} &lt;name&gt;</code>`;
  try {
    await stub.updateModel(name, { enabled: enable });
    return `${enable ? "✅ فعال شد" : "⛔ غیرفعال شد"}: ${esc(name)}`;
  } catch (e) {
    return `❌ ${esc(e.message || String(e))}`;
  }
}

export async function cmdToggleKey(stub, args, enable) {
  const [id] = args;
  if (!id || Number.isNaN(Number(id))) return `فرمت درست:\n<code>/${enable ? "enablekey" : "disablekey"} &lt;id&gt;</code>`;
  try {
    await stub.updateKey(Number(id), { enabled: enable });
    return `${enable ? "✅ فعال شد" : "⛔ غیرفعال شد"}: کلید #${id}`;
  } catch (e) {
    return `❌ ${esc(e.message || String(e))}`;
  }
}

export async function cmdSeed(stub) {
  for (const m of SEED_MODELS) await stub.addModel(m);
  await stub.addKeysBulk(SEED_KEYS);
  return `✅ ${SEED_MODELS.length} مدل و ${SEED_KEYS.length} کلید اولیه ثبت شدند. با /status چک کن.`;
}
