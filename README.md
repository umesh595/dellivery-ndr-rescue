# Dellivery NDR Rescue

An AI agent that reaches customers on a WhatsApp-style chat after a failed (COD) delivery
attempt, resolves the problem in their own language (English / Hindi / Hinglish / Tamil),
and writes the outcome back to Dellivery's TMS — built for the India AI Open, Round 2
(Forward Deployed Engineer track).

See [`docs/discovery.md`](docs/discovery.md) for the discovery note and
[`docs/PRD.md`](docs/PRD.md) for the full requirements-to-code mapping.

## Quick start

```bash
cd server
npm install
cp .env.example .env     # edit as needed
npm start                # http://localhost:4000
```

Open `http://localhost:4000` for the ops console + customer-chat demo tab.

### Try it against the live TMS sandbox
```bash
curl -s -X POST https://d2fx6o52qv8n2b.cloudfront.net/v1/sandbox/tenants \
  -H "Content-Type: application/json" -d '{"name":"demo"}'
# -> {"tenant_id":"...","api_key":"tms_...","ndr_events":2000}
```
Paste that `api_key` and any open AWB into the "Customer Chat (demo)" tab (or use "Create
sandbox key" / "Pick random open NDR" buttons), and talk to the agent as the customer.

### Test hooks (graders / automation)
Set `ENABLE_EVAL_HOOKS=true` and the server exposes exactly the contract from the brief:
```
POST /api/eval/conversations                      {"awb","tms_api_key"} -> {conversation_id, messages}
POST /api/eval/conversations/:id/messages          {"text"}              -> {messages}
```

### Eval harness (G1)
```bash
ENABLE_EVAL_HOOKS=true node src/index.js &
node eval/run_eval.js --limit 300   # replays all 300 gold sample conversations, prints accuracy + cost
```

## Architecture
```
TMS sandbox --(poll + webhook)--> orchestrator (Express) --> SQLite (node:sqlite, built-in, no native deps)
                                        |
                          deterministic NLU + dialogue state machine (agent/)
                                        |
                     customer chat channel  <-->  ops console (live list, filters, takeover, metrics)
```
The agent's decisions are deterministic (regex/keyword NLU + a state machine) so behaviour
is reproducible against the gold eval set and works with zero external API keys. An optional
`ANTHROPIC_API_KEY` only re-phrases an already-decided, pre-screened message — it never
decides the outcome, and every outgoing message (templated or LLM-phrased) is scanned by a
safety gate that blocks any discount/refund/free-delivery promise before it's sent.

## Project layout
```
server/
  src/
    agent/        NLU, language detection, dialogue state machine, templates, safety, optional LLM rephrasing
    tms/          TMS API client (rate limit, retry/backoff, pagination, idempotent writes) + poller
    routes/       eval hooks, ops console API, customer chat API, webhook receiver
    db/           SQLite schema (conversations, messages, timeline_events, idempotency_keys, opt_outs)
    config/       env config + per-brand config (G2)
  eval/           gold-set eval harness (G1)
  test/           unit tests (node --test)
web/public/       ops console + customer chat demo (static SPA, no build step)
docs/             discovery note, PRD
```

## Safety (M6)
- Phone numbers and 6-digit pincodes are masked before touching any log line or LLM prompt;
  full address text is never sent to an LLM at all (`src/util/pii.js`).
- Every outgoing message — template or LLM-phrased — is scanned for discount/refund/free-
  delivery promises before it is sent (`src/agent/safety.js`); refusing a discount ("I can't
  offer one, but...") is explicitly allowed, only an *offer* is blocked.
- "STOP" triggers the TMS's own per-shipment opt-out endpoint and the conversation is marked
  so no further message is ever sent for that shipment.

## Bonus features implemented
- **Pincode serviceability check** before any address write-back (`checkPincode` in
  `src/tms/client.js`, wired into the address flow in `src/agent/conversation.js`).
- **Replies in Tamil and Hindi script**, not just Hinglish (see `src/agent/templates.js`).
- Outbound voice calling was scoped but not built: it needs a telephony provider (Twilio
  etc.) and credentials this pilot doesn't have; the escalation path that would trigger it
  (no reply after one reminder) is already implemented in `src/agent/reminder.js`.

## Status
Built and tested end-to-end against the live TMS sandbox across all 5 reason codes and all
4 languages, including abuse, off-topic, discount-refusal, and STOP edge cases.
`docs/eval-history.md` tracks eval-harness accuracy across the build; see commit history for
what each fix was and why. Live deployment is intentionally not wired up yet (by request,
pending a deploy-target decision) — everything else, including the eval/test hooks, runs
and is verified locally and in CI.
