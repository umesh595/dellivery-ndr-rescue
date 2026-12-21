const API = '';
let selectedConvId = null;
let chatConvId = null;
let chatSince = null;
let chatPollHandle = null;

function el(id) { return document.getElementById(id); }

document.querySelectorAll('.tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    el(`tab-${btn.dataset.tab}`).classList.add('active');
    if (btn.dataset.tab === 'metrics') loadMetrics();
  });
});

async function api(path, opts) {
  const res = await fetch(API + path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText);
  return res.json();
}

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

async function loadList() {
  const { conversations } = await api(`/api/console/conversations?${qs()}`);
  const list = el('conv-list');
  list.innerHTML = '';
  conversations.forEach((c) => {
    const div = document.createElement('div');
    div.className = 'conv-item' + (c.id === selectedConvId ? ' selected' : '');
    div.innerHTML = `
      <div class="row1"><span>${c.customer_name || 'Customer'}</span><span class="badge ${c.status}">${c.status}</span></div>
      <div class="row2">${c.awb} · ${c.brand || ''} · ${c.reason_code} · ${c.language}</div>
    `;
    div.addEventListener('click', () => selectConversation(c.id));
    list.appendChild(div);
  });
}

async function selectConversation(id) {
  selectedConvId = id;
  await loadList();
  const { conversation, messages, timeline } = await api(`/api/console/conversations/${id}`);
  const pane = el('detail-pane');
  pane.innerHTML = `
    <div class="conv-header">
      <div>
        <h2>${conversation.customer_name || 'Customer'} — ${conversation.awb}</h2>
        <div class="meta">${conversation.brand || ''} · ${conversation.reason_code} · ${conversation.language} · status: ${conversation.status}${conversation.human_takeover ? ' · 🙋 human takeover' : ''}</div>
      </div>
      <div class="actions">
        ${conversation.human_takeover
          ? '<button id="btn-release">Release to bot</button>'
          : '<button id="btn-takeover">Take over</button>'}
        <button id="btn-resolve">Mark resolved</button>
      </div>
    </div>
    <div class="msg-list" id="msg-list"></div>
    <div class="ops-reply">
      <input id="ops-text" placeholder="Reply to customer as ops…" />
      <button id="ops-send">Send</button>
    </div>
    <div class="timeline">
      <h3>Timeline</h3>
      <div id="tl-list"></div>
    </div>
  `;
  const msgList = el('msg-list');
  messages.forEach((m) => {
    const d = document.createElement('div');
    d.className = `msg ${m.sender}`;
    d.innerHTML = `<div class="sender">${m.sender}</div>${escapeHtml(m.text)}`;
    msgList.appendChild(d);
  });
  const tlList = el('tl-list');
  timeline.forEach((t) => {
    const d = document.createElement('div');
    d.className = 'tl-item';
    d.innerHTML = `<b>${t.type}</b> — ${new Date(t.created_at).toLocaleString()}`;
    tlList.appendChild(d);
  });

  const takeoverBtn = el('btn-takeover');
  if (takeoverBtn) takeoverBtn.addEventListener('click', async () => {
    await api(`/api/console/conversations/${id}/takeover`, { method: 'POST', body: JSON.stringify({}) });
    selectConversation(id);
  });
  const releaseBtn = el('btn-release');
  if (releaseBtn) releaseBtn.addEventListener('click', async () => {
    await api(`/api/console/conversations/${id}/release`, { method: 'POST', body: JSON.stringify({}) });
    selectConversation(id);
  });
  el('btn-resolve').addEventListener('click', async () => {
    await api(`/api/console/conversations/${id}/resolve`, { method: 'POST', body: JSON.stringify({}) });
    selectConversation(id);
  });
  el('ops-send').addEventListener('click', async () => {
    const text = el('ops-text').value.trim();
    if (!text) return;
    await api(`/api/console/conversations/${id}/ops-message`, { method: 'POST', body: JSON.stringify({ text }) });
    el('ops-text').value = '';
    selectConversation(id);
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

el('f-refresh').addEventListener('click', loadList);
['f-status', 'f-reason', 'f-lang'].forEach((id) => el(id).addEventListener('change', loadList));
el('f-q').addEventListener('keyup', (e) => { if (e.key === 'Enter') loadList(); });

async function loadMetrics() {
  const m = await api('/api/console/metrics');
  const grid = el('metrics-grid');
  const cards = [
    ['Contacted', m.contacted],
    ['Resolved', m.resolved],
    ['Rescued %', m.rescued_pct + '%'],
    ['RTO', m.rto],
    ['Escalated', m.escalated],
    ['Opted out', m.opted_out],
    ['Median time to resolve (min)', m.median_time_to_resolve_minutes != null ? Math.round(m.median_time_to_resolve_minutes) : '—'],
    ['₹ per rescued shipment', m.cost_per_rescued_shipment_inr != null ? m.cost_per_rescued_shipment_inr : '—'],
  ];
  grid.innerHTML = cards.map(([label, value]) => `
    <div class="metric-card"><div class="label">${label}</div><div class="value">${value}</div></div>
  `).join('');
}

// --- Customer chat demo ---
el('chat-new-key').addEventListener('click', async () => {
  const res = await fetch('/api/console/create-sandbox-key', { method: 'POST' }).catch(() => null);
  if (res && res.ok) {
    const j = await res.json();
    el('chat-apikey').value = j.api_key;
  }
});

el('chat-random-ndr').addEventListener('click', async () => {
  const key = el('chat-apikey').value.trim();
  if (!key) { alert('Create or paste a TMS API key first'); return; }
  try {
    const j = await api(`/api/console/random-open-ndr?tms_api_key=${encodeURIComponent(key)}`);
    el('chat-awb').value = j.awb || '';
  } catch (e) {
    alert(e.message);
  }
});

el('chat-start').addEventListener('click', async () => {
  const tms_api_key = el('chat-apikey').value.trim();
  const awb = el('chat-awb').value.trim();
  if (!tms_api_key || !awb) { alert('API key and AWB required'); return; }
  const win = el('chat-window');
  win.innerHTML = '';
  try {
    const j = await api('/api/chat/start', { method: 'POST', body: JSON.stringify({ awb, tms_api_key }) });
    chatConvId = j.conversation_id;
    chatSince = null;
    j.messages.forEach((m) => appendChatBubble('agent', m.text));
    el('chat-input').disabled = false;
    el('chat-send').disabled = false;
    if (chatPollHandle) clearInterval(chatPollHandle);
    chatPollHandle = setInterval(pollChat, 3000);
  } catch (e) {
    alert(e.message);
  }
});

function appendChatBubble(sender, text) {
  const win = el('chat-window');
  const d = document.createElement('div');
  d.className = `msg ${sender}`;
  d.innerHTML = `<div class="sender">${sender}</div>${escapeHtml(text)}`;
  win.appendChild(d);
  win.scrollTop = win.scrollHeight;
}

async function pollChat() {
  if (!chatConvId) return;
  const q = chatSince ? `?since=${encodeURIComponent(chatSince)}` : '';
  const j = await api(`/api/chat/${chatConvId}/messages${q}`).catch(() => null);
  if (!j) return;
  if (j.messages.length) {
    chatSince = j.messages[j.messages.length - 1].created_at;
  }
}

el('chat-send').addEventListener('click', sendChat);
el('chat-input').addEventListener('keyup', (e) => { if (e.key === 'Enter') sendChat(); });

async function sendChat() {
  const input = el('chat-input');
  const text = input.value.trim();
  if (!text || !chatConvId) return;
  appendChatBubble('customer', text);
  input.value = '';
  try {
    const j = await api(`/api/chat/${chatConvId}/messages`, { method: 'POST', body: JSON.stringify({ text }) });
    j.messages.forEach((m) => appendChatBubble('agent', m.text));
  } catch (e) {
    appendChatBubble('system', 'Error: ' + e.message);
  }
}

loadList();
