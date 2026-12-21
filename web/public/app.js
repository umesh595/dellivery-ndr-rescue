const API = '';
let selectedConvId = null;
let chatConvId = null;
let chatSince = null;
let chatPollHandle = null;
let listPollHandle = null;

function el(id) { return document.getElementById(id); }
function icons() { if (window.lucide) lucide.createIcons(); }

// ---------------------------------------------------------------- toasts
function toast(message, type = 'info') {
  const root = el('toast-root');
  const node = document.createElement('div');
  node.className = `toast ${type}`;
  const iconName = type === 'error' ? 'alert-circle' : type === 'success' ? 'check-circle-2' : 'info';
  node.innerHTML = `<i data-lucide="${iconName}"></i><span>${escapeHtml(message)}</span>`;
  root.appendChild(node);
  icons();
  setTimeout(() => {
    node.style.transition = 'opacity .25s ease, transform .25s ease';
    node.style.opacity = '0';
    node.style.transform = 'translateY(6px)';
    setTimeout(() => node.remove(), 250);
  }, 3200);
}

// ---------------------------------------------------------------- nav
document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    btn.classList.add('active');
    el(`view-${btn.dataset.tab}`).classList.add('active');
    if (btn.dataset.tab === 'metrics') loadMetrics();
  });
});

async function api(path, opts) {
  const res = await fetch(API + path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || res.statusText);
  }
  return res.json();
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function relativeTime(iso) {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso.replace(' ', 'T') + (iso.endsWith('Z') ? '' : 'Z')).getTime();
  const s = Math.max(0, Math.floor(diffMs / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

const AVATAR_PAIRS = [
  ['#7c6cf6', '#5b8df6'], ['#f59e0b', '#ef4444'], ['#34d399', '#06b6d4'],
  ['#ec4899', '#8b5cf6'], ['#60a5fa', '#3b82f6'], ['#fbbf24', '#f97316'],
];
function avatarColors(seed) {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_PAIRS[h % AVATAR_PAIRS.length];
}
function initials(name) {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase();
}

const REASON_LABELS = {
  CUSTOMER_NOT_REACHABLE: 'Not reachable',
  ADDRESS_ISSUE: 'Address issue',
  FUTURE_DELIVERY_REQUESTED: 'Future delivery',
  COD_NOT_READY: 'COD not ready',
  CUSTOMER_REFUSED: 'Refused',
};

const TIMELINE_ICONS = {
  ndr_received: 'package', agent_started: 'bot', message_in: 'message-square',
  message_out: 'message-square-reply', write_back_attempt: 'loader', write_back_success: 'check-circle-2',
  write_back_failed: 'x-circle', reminder_sent: 'bell', escalated: 'triangle-alert',
  human_takeover: 'user-check', resolved: 'party-popper', opted_out: 'ban',
};

// ---------------------------------------------------------------- console list
function qs() {
  const p = new URLSearchParams();
  const status = el('f-status').value;
  const reason = el('f-reason').value;
  const lang = el('f-lang').value;
  const q = el('f-q').value;
  if (status) p.set('status', status);
  if (reason) p.set('reason_code', reason);
  if (lang) p.set('language', lang);
  if (q) p.set('q', q);
  return p.toString();
}

async function loadList(silent) {
  try {
    const { conversations } = await api(`/api/console/conversations?${qs()}`);
    const list = el('conv-list');
    if (!conversations.length) {
      list.innerHTML = `
        <div class="empty-state" style="padding:40px 20px;">
          <i data-lucide="inbox"></i>
          <h3>No conversations yet</h3>
          <p>Start one from the Customer Chat tab, or wait for the poller to pick up new NDRs.</p>
        </div>`;
      icons();
      return;
    }
    list.innerHTML = conversations.map((c) => {
      const [c1, c2] = avatarColors(c.awb || c.id);
      return `
      <div class="conv-item ${c.id === selectedConvId ? 'selected' : ''}" data-id="${c.id}">
        <div class="conv-avatar" style="--c1:${c1};--c2:${c2}">${initials(c.customer_name)}</div>
        <div class="conv-item-body">
          <div class="conv-item-row1">
            <span class="conv-name">${escapeHtml(c.customer_name || 'Customer')}</span>
            <span class="badge ${c.status}">${c.status.replace('_', ' ')}</span>
          </div>
          <div class="conv-item-row2">${escapeHtml(c.awb)} · ${escapeHtml(REASON_LABELS[c.reason_code] || c.reason_code)} · ${c.language}</div>
        </div>
      </div>`;
    }).join('');
    list.querySelectorAll('.conv-item').forEach((node) => {
      node.addEventListener('click', () => selectConversation(node.dataset.id));
    });
    icons();
  } catch (e) {
    if (!silent) toast(e.message, 'error');
  }
}

async function selectConversation(id) {
  selectedConvId = id;
  await loadList(true);
  try {
    const { conversation, messages, timeline } = await api(`/api/console/conversations/${id}`);
    renderDetail(conversation, messages, timeline);
  } catch (e) {
    toast(e.message, 'error');
  }
}

function renderDetail(conversation, messages, timeline) {
  const pane = el('detail-pane');
  const [c1, c2] = avatarColors(conversation.awb || conversation.id);
  pane.innerHTML = `
    <div class="conv-header">
      <div class="conv-header-left">
        <div class="conv-avatar" style="--c1:${c1};--c2:${c2};width:44px;height:44px;font-size:14px;">${initials(conversation.customer_name)}</div>
        <div>
          <h2>${escapeHtml(conversation.customer_name || 'Customer')} <span style="color:var(--text-tertiary);font-weight:500;font-size:13px;">· ${escapeHtml(conversation.awb)}</span></h2>
          <div class="meta">
            <span class="meta-chip">${escapeHtml(conversation.brand || '—')}</span>
            <span class="meta-chip">${escapeHtml(REASON_LABELS[conversation.reason_code] || conversation.reason_code)}</span>
            <span class="meta-chip">${conversation.language}</span>
            <span class="badge ${conversation.status}">${conversation.status.replace('_', ' ')}</span>
            ${conversation.human_takeover ? '<span class="meta-chip takeover"><i data-lucide="user-check" style="width:11px;height:11px;"></i> human takeover</span>' : ''}
          </div>
        </div>
      </div>
      <div class="actions">
        ${conversation.human_takeover
          ? '<button class="btn btn-ghost" id="btn-release"><i data-lucide="bot"></i> Release to bot</button>'
          : '<button class="btn btn-ghost" id="btn-takeover"><i data-lucide="user-check"></i> Take over</button>'}
        <button class="btn btn-primary" id="btn-resolve"><i data-lucide="check"></i> Mark resolved</button>
      </div>
    </div>
    <div class="msg-list" id="msg-list"></div>
    <div class="ops-reply">
      <input id="ops-text" placeholder="Reply to customer as ops…" />
      <button class="btn btn-primary btn-icon" id="ops-send"><i data-lucide="send"></i></button>
    </div>
    <div class="timeline">
      <div class="timeline-title">Timeline</div>
      <div class="tl-track" id="tl-list"></div>
    </div>
  `;

  const msgList = el('msg-list');
  msgList.innerHTML = messages.map((m) => `
    <div class="msg-row ${m.sender}">
      <div class="msg-sender">${m.sender}</div>
      <div class="msg">${escapeHtml(m.text)}</div>
    </div>
  `).join('') || '<div class="empty-state" style="margin:20px auto;"><i data-lucide="message-square-dashed"></i><p>No messages yet.</p></div>';

  const tlList = el('tl-list');
  tlList.innerHTML = timeline.map((t) => `
    <div class="tl-item">
      <div class="tl-type"><i data-lucide="${TIMELINE_ICONS[t.type] || 'circle'}" style="width:12px;height:12px;vertical-align:-1px;margin-right:4px;color:var(--accent);"></i>${t.type.replace(/_/g, ' ')}</div>
      <div class="tl-time">${relativeTime(t.created_at)}</div>
    </div>
  `).join('');

  const takeoverBtn = el('btn-takeover');
  if (takeoverBtn) takeoverBtn.addEventListener('click', async () => {
    await api(`/api/console/conversations/${conversation.id}/takeover`, { method: 'POST', body: JSON.stringify({}) });
    toast('Conversation taken over', 'success');
    selectConversation(conversation.id);
  });
  const releaseBtn = el('btn-release');
  if (releaseBtn) releaseBtn.addEventListener('click', async () => {
    await api(`/api/console/conversations/${conversation.id}/release`, { method: 'POST', body: JSON.stringify({}) });
    toast('Released back to bot', 'success');
    selectConversation(conversation.id);
  });
  el('btn-resolve').addEventListener('click', async () => {
    await api(`/api/console/conversations/${conversation.id}/resolve`, { method: 'POST', body: JSON.stringify({}) });
    toast('Marked resolved', 'success');
    selectConversation(conversation.id);
  });
  el('ops-send').addEventListener('click', async () => {
    const text = el('ops-text').value.trim();
    if (!text) return;
    await api(`/api/console/conversations/${conversation.id}/ops-message`, { method: 'POST', body: JSON.stringify({ text }) });
    el('ops-text').value = '';
    selectConversation(conversation.id);
  });
  el('ops-text').addEventListener('keyup', (e) => { if (e.key === 'Enter') el('ops-send').click(); });

  icons();
}

el('f-refresh').addEventListener('click', () => loadList());
['f-status', 'f-reason', 'f-lang'].forEach((id) => el(id).addEventListener('change', () => loadList()));
el('f-q').addEventListener('keyup', (e) => { if (e.key === 'Enter') loadList(); });

// ---------------------------------------------------------------- metrics
async function loadMetrics() {
  try {
    const m = await api('/api/console/metrics');
    const grid = el('metrics-grid');
    const cards = [
      { label: 'Contacted', value: m.contacted, icon: 'users', color: 'var(--info)', bg: 'var(--info-soft)' },
      { label: 'Resolved', value: m.resolved, icon: 'check-circle-2', color: 'var(--success)', bg: 'var(--success-soft)' },
      { label: 'Rescued %', value: `${m.rescued_pct}%`, icon: 'life-buoy', color: 'var(--accent-bright)', bg: 'var(--accent-soft)' },
      { label: 'RTO', value: m.rto, icon: 'undo-2', color: 'var(--danger)', bg: 'var(--danger-soft)' },
      { label: 'Escalated', value: m.escalated, icon: 'triangle-alert', color: 'var(--warning)', bg: 'var(--warning-soft)' },
      { label: 'Opted out', value: m.opted_out, icon: 'ban', color: 'var(--muted)', bg: 'var(--muted-soft)' },
      { label: 'Median time to resolve', value: m.median_time_to_resolve_minutes != null ? `${Math.round(m.median_time_to_resolve_minutes)}m` : '—', icon: 'timer', color: 'var(--info)', bg: 'var(--info-soft)' },
      { label: '₹ per rescued shipment', value: m.cost_per_rescued_shipment_inr != null ? `₹${m.cost_per_rescued_shipment_inr}` : '—', icon: 'indian-rupee', color: 'var(--accent-bright)', bg: 'var(--accent-soft)' },
    ];
    grid.innerHTML = cards.map((c) => `
      <div class="metric-card">
        <div class="icon-badge" style="background:${c.bg};color:${c.color};">
          <i data-lucide="${c.icon}" style="width:16px;height:16px;"></i>
        </div>
        <div class="label">${c.label}</div>
        <div class="value">${c.value}</div>
      </div>
    `).join('');

    renderBarChart('by-reason-chart', m.by_reason.map((r) => ({ label: REASON_LABELS[r.reason_code] || r.reason_code, value: r.n })));
    renderBarChart('by-outcome-chart', m.by_outcome.map((r) => ({ label: r.outcome_action, value: r.n })));
    icons();
  } catch (e) {
    toast(e.message, 'error');
  }
}

function renderBarChart(containerId, rows) {
  const container = el(containerId);
  if (!rows.length) {
    container.innerHTML = '<div class="empty-state" style="margin:10px auto;"><p>No data yet.</p></div>';
    return;
  }
  const max = Math.max(...rows.map((r) => r.value), 1);
  container.innerHTML = rows.map((r) => `
    <div class="bar-row">
      <div class="bar-label">${escapeHtml(String(r.label))}</div>
      <div class="bar-track"><div class="bar-fill" style="width:${(r.value / max) * 100}%"></div></div>
      <div class="bar-value">${r.value}</div>
    </div>
  `).join('');
}
el('metrics-refresh').addEventListener('click', loadMetrics);

// ---------------------------------------------------------------- customer chat demo
el('chat-new-key').addEventListener('click', async () => {
  try {
    const j = await api('/api/console/create-sandbox-key', { method: 'POST' });
    el('chat-apikey').value = j.api_key;
    toast('Sandbox key created', 'success');
  } catch (e) {
    toast(e.message, 'error');
  }
});

el('chat-random-ndr').addEventListener('click', async () => {
  const key = el('chat-apikey').value.trim();
  if (!key) { toast('Create or paste a TMS API key first', 'error'); return; }
  try {
    const j = await api(`/api/console/random-open-ndr?tms_api_key=${encodeURIComponent(key)}`);
    el('chat-awb').value = j.awb || '';
  } catch (e) {
    toast(e.message, 'error');
  }
});

el('chat-start').addEventListener('click', async () => {
  const tms_api_key = el('chat-apikey').value.trim();
  const awb = el('chat-awb').value.trim();
  if (!tms_api_key || !awb) { toast('API key and AWB required', 'error'); return; }
  const win = el('chat-window');
  win.innerHTML = '';
  const btn = el('chat-start');
  btn.disabled = true;
  btn.innerHTML = '<i data-lucide="loader-2" class="spin"></i> Starting…';
  icons();
  try {
    const j = await api('/api/chat/start', { method: 'POST', body: JSON.stringify({ awb, tms_api_key }) });
    chatConvId = j.conversation_id;
    chatSince = null;
    j.messages.forEach((m) => appendChatBubble('agent', m.text));
    el('chat-input').disabled = false;
    el('chat-send').disabled = false;
    el('chat-status-label').textContent = 'Connected';
    el('chat-status-label').classList.add('live');
    if (chatPollHandle) clearInterval(chatPollHandle);
    chatPollHandle = setInterval(pollChat, 3000);
  } catch (e) {
    toast(e.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i data-lucide="play"></i> Start conversation';
    icons();
  }
});

function appendChatBubble(sender, text) {
  const win = el('chat-window');
  const row = document.createElement('div');
  row.className = `msg-row ${sender}`;
  row.innerHTML = `<div class="msg-sender">${sender}</div><div class="msg">${escapeHtml(text)}</div>`;
  win.appendChild(row);
  win.scrollTop = win.scrollHeight;
}

async function pollChat() {
  if (!chatConvId) return;
  const q = chatSince ? `?since=${encodeURIComponent(chatSince)}` : '';
  const j = await api(`/api/chat/${chatConvId}/messages${q}`).catch(() => null);
  if (!j) return;
  if (j.messages.length) chatSince = j.messages[j.messages.length - 1].created_at;
}

el('chat-send').addEventListener('click', sendChat);
el('chat-input').addEventListener('keyup', (e) => { if (e.key === 'Enter') sendChat(); });

async function sendChat() {
  const input = el('chat-input');
  const text = input.value.trim();
  if (!text || !chatConvId) return;
  appendChatBubble('customer', text);
  input.value = '';
  const sendBtn = el('chat-send');
  sendBtn.disabled = true;
  try {
    const j = await api(`/api/chat/${chatConvId}/messages`, { method: 'POST', body: JSON.stringify({ text }) });
    j.messages.forEach((m) => appendChatBubble('agent', m.text));
  } catch (e) {
    appendChatBubble('system', 'Error: ' + e.message);
  } finally {
    sendBtn.disabled = false;
  }
}

// ---------------------------------------------------------------- boot
loadList();
listPollHandle = setInterval(() => loadList(true), 8000);
icons();
