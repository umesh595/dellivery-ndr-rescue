// G1: eval harness over the 300 gold sample conversations, run against a live server with
// ENABLE_EVAL_HOOKS=true. For each sample we mint a fresh sandbox NDR matching its
// reason_code/language (the gold set doesn't ship real AWBs), start a conversation, replay
// customer_turns in order, then compare our recorded outcome_action to gold.action.
//
// Usage:
//   ENABLE_EVAL_HOOKS=true node src/index.js   (in one terminal)
//   node eval/run_eval.js [--limit N] [--base http://localhost:4000]
//
// Cost model: COST_PER_LLM_CALL_PAISE + STATIC_COST_PER_CONVERSATION_PAISE per conversation,
// same figures the ops console's /api/console/metrics uses, so the two numbers agree.

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
function argVal(name, def) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
}

const BASE = argVal('base', 'http://localhost:4000');
const LIMIT = parseInt(argVal('limit', '300'), 10);
const TMS_BASE = process.env.TMS_BASE_URL || 'https://d2fx6o52qv8n2b.cloudfront.net';

const SAMPLE_PATH =
  argVal('samples', null) ||
  path.join(__dirname, '..', '..', '_pilot_pack_raw', 'extracted', 'sample_conversations.jsonl');

function loadSamples(limit) {
  const lines = fs.readFileSync(SAMPLE_PATH, 'utf-8').trim().split('\n');
  return lines.slice(0, limit).map((l) => JSON.parse(l));
}

async function createTenantKey() {
  const res = await fetch(`${TMS_BASE}/v1/sandbox/tenants`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: `eval-harness-${Date.now()}` }),
  });
  return (await res.json()).api_key;
}

async function createSandboxNdr(apiKey, sample) {
  const res = await fetch(`${TMS_BASE}/v1/sandbox/ndr`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      reason_code: sample.reason_code,
      language: sample.language === 'hinglish' ? 'hi' : sample.language,
      customer_name: `Eval ${sample.conversation_id}`,
    }),
  });
  if (!res.ok) throw new Error(`sandbox ndr create failed: ${res.status}`);
  return res.json();
}

async function startConv(apiKey, awb) {
  const res = await fetch(`${BASE}/api/eval/conversations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ awb, tms_api_key: apiKey }),
  });
  if (!res.ok) throw new Error(`start failed: ${res.status} ${await res.text()}`);
  return res.json();
}

async function sendMessage(convId, text) {
  const res = await fetch(`${BASE}/api/eval/conversations/${convId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new Error(`message failed: ${res.status} ${await res.text()}`);
  return res.json();
}

async function getConversationDetail(convId) {
  const res = await fetch(`${BASE}/api/console/conversations/${convId}`);
  if (!res.ok) throw new Error(`detail failed: ${res.status}`);
  return res.json();
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// The sandbox TMS is deliberately flaky; this is harness-only convenience retry logic
// (the graded server already does this properly in src/tms/client.js).
async function withRetry(fn, attempts = 4) {
  let lastErr;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      await sleep(300 * 2 ** i);
    }
  }
  throw lastErr;
}

async function main() {
  const samples = loadSamples(LIMIT);
  console.log(`Loaded ${samples.length} sample conversations from ${SAMPLE_PATH}`);
  const apiKey = await createTenantKey();
  console.log(`Using eval tenant key: ${apiKey}`);

  let correct = 0;
  let total = 0;
  let totalLlmCalls = 0;
  const failures = [];

  for (const sample of samples) {
    total += 1;
    try {
      const ndr = await withRetry(() => createSandboxNdr(apiKey, sample));
      const { conversation_id: convId } = await withRetry(() => startConv(apiKey, ndr.awb));
      for (const turn of sample.customer_turns || []) {
        await withRetry(() => sendMessage(convId, turn));
        await sleep(60); // be gentle on the 30/min TMS limiter shared across the whole eval run
      }
      const detail = await getConversationDetail(convId);
      totalLlmCalls += detail.conversation.llm_calls || 0;
      const expected = sample.gold.action;
      const got = detail.conversation.outcome_action;
      const expectedNoReply = expected === 'no_reply' && (sample.customer_turns || []).length === 0;
      const ok = got === expected || (expectedNoReply && (got === null || got === undefined));
      if (ok) correct += 1;
      else failures.push({ id: sample.conversation_id, expected, got });
    } catch (e) {
      failures.push({ id: sample.conversation_id, error: e.message });
    }
    await sleep(80);
  }

  const accuracy = total ? ((correct / total) * 100).toFixed(1) : '0.0';
  const costPaise =
    total * (parseInt(process.env.STATIC_COST_PER_CONVERSATION_PAISE || '5', 10)) +
    totalLlmCalls * (parseInt(process.env.COST_PER_LLM_CALL_PAISE || '20', 10));

  console.log('\n=== Eval results ===');
  console.log(`Total: ${total}, Correct: ${correct}, Accuracy: ${accuracy}%`);
  console.log(`Estimated cost: Rs ${(costPaise / 100 / Math.max(total, 1)).toFixed(3)} per conversation`);
  if (failures.length) {
    console.log(`\nFailures (${failures.length}):`);
    failures.slice(0, 30).forEach((f) => console.log(JSON.stringify(f)));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
