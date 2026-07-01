// ============================================
// API 管理 - 密钥管理 + 自定义接口管理
// 水印: jty
// ============================================

(function () {
  'use strict';

  const API_BASE = '/api';

  // DOM 引用
  const $ = id => document.getElementById(id);
  const tabApiBtn = $('tabApiBtn');
  const apiKeyCreateBtn = $('apiKeyCreateBtn');
  const apiKeysList = $('apiKeysList');
  const apiBaseUrl = $('apiBaseUrl');
  const endpointAddBtn = $('endpointAddBtn');
  const endpointList = $('endpointList');
  const endpointResultSection = $('endpointResultSection');
  const endpointResult = $('endpointResult');
  const endpointResultCloseBtn = $('endpointResultCloseBtn');

  // ============================================
  // Toast
  // ============================================
  function toast(msg, isError) {
    const existing = document.querySelector('.kb-toast');
    if (existing) existing.remove();
    const el = document.createElement('div');
    el.className = 'kb-toast' + (isError ? ' error' : '');
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity 0.3s'; setTimeout(() => el.remove(), 300); }, 3000);
  }

  // ============================================
  // 工具
  // ============================================
  function esc(s) { if (!s) return ''; const d = document.createElement('div'); d.textContent = String(s); return d.innerHTML; }
  function fmtTime(d) {
    if (!d) return ''; const t = Date.now() - new Date(d).getTime();
    if (t < 60000) return '刚刚'; if (t < 3600000) return Math.floor(t / 60000) + ' 分钟前';
    if (t < 86400000) return Math.floor(t / 3600000) + ' 小时前';
    return new Date(d).toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' });
  }
  function fmtSize(b) { if (!b) return '0B'; if (b < 1024) return b + 'B'; if (b < 1048576) return (b / 1024).toFixed(1) + 'KB'; return (b / 1048576).toFixed(1) + 'MB'; }

  // ============================================
  // 通用弹窗
  // ============================================
  function openModal(title, bodyHtml, btnText, onConfirm, stayOpen) {
    const overlay = document.createElement('div');
    overlay.className = 'kb-modal-overlay';
    overlay.innerHTML = '<div class="kb-modal" style="max-width:540px">'
      + '<h3>' + title + '</h3>'
      + '<div id="modalBody">' + bodyHtml + '</div>'
      + '<div class="kb-modal-actions">'
      + '<button class="kb-btn kb-btn-secondary" id="modalCancelBtn">取消</button>'
      + '<button class="kb-btn kb-btn-primary" id="modalConfirmBtn">' + btnText + '</button>'
      + '</div></div>';
    document.body.appendChild(overlay);

    const cancelBtn = overlay.querySelector('#modalCancelBtn');
    const confirmBtn = overlay.querySelector('#modalConfirmBtn');
    const close = () => overlay.remove();

    cancelBtn.addEventListener('click', close);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

    const firstInput = overlay.querySelector('input, textarea, select');
    if (firstInput) setTimeout(() => firstInput.focus(), 100);

    confirmBtn.addEventListener('click', async () => {
      confirmBtn.disabled = true;
      confirmBtn.textContent = '⏳ 处理中...';
      try {
        const result = await onConfirm();
        if (result === null) { confirmBtn.disabled = false; confirmBtn.textContent = btnText; return; }
        close();
        if (!stayOpen && result && result.success) toast('✅ 操作成功');
        // 刷新
        loadEndpoints(); loadApiKeys();
        // 显示新密钥
        if (result && result.data && result.data.key) showNewKey(result.data.key, result.data.name);
      } catch (err) {
        toast('❌ ' + err.message, true);
        confirmBtn.disabled = false;
        confirmBtn.textContent = btnText;
      }
    });
  }

  function showNewKey(key, name) {
    const overlay = document.createElement('div');
    overlay.className = 'kb-modal-overlay';
    overlay.innerHTML = '<div class="kb-modal" style="border-color:rgba(255,170,0,0.4);max-width:500px">'
      + '<h3>⚠️ 密钥创建成功</h3>'
      + '<p style="color:rgba(255,255,255,0.6);font-size:0.85rem;margin-bottom:12px">请立即复制并保存，关闭后将不再显示完整密钥。</p>'
      + '<div style="background:rgba(0,0,0,0.3);padding:12px 16px;border-radius:10px;margin-bottom:14px">'
      + '<div style="font-size:0.75rem;color:rgba(255,255,255,0.4);margin-bottom:4px">密钥名称: ' + esc(name) + '</div>'
      + '<code style="font-size:0.85rem;word-break:break-all;color:#fbbf24">' + esc(key) + '</code></div>'
      + '<div class="kb-modal-actions">'
      + '<button class="kb-btn kb-btn-primary" id="copyKeyBtn">📋 复制密钥</button>'
      + '<button class="kb-btn kb-btn-secondary" id="closeKeyBtn">已保存，关闭</button>'
      + '</div></div>';
    document.body.appendChild(overlay);
    overlay.querySelector('#copyKeyBtn').addEventListener('click', () => {
      navigator.clipboard.writeText(key).then(() => toast('✅ 已复制')).catch(() => {
        const ta = document.createElement('textarea'); ta.value = key; document.body.appendChild(ta); ta.select();
        document.execCommand('copy'); ta.remove(); toast('✅ 已复制');
      });
    });
    overlay.querySelector('#closeKeyBtn').addEventListener('click', () => overlay.remove());
    overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
  }

  // ============================================
  // API 密钥管理
  // ============================================
  async function loadApiKeys() {
    if (!apiKeysList) return;
    apiKeysList.innerHTML = '<div class="kb-empty">⏳ 加载中...</div>';
    try {
      const res = await fetch('/api/keys');
      const json = await res.json();
      if (!json.success || !json.data || json.data.length === 0) {
        apiKeysList.innerHTML = '<div class="kb-empty"><p style="font-size:1.2rem;margin-bottom:8px">🔑</p><p>暂无 API 密钥</p><p style="font-size:0.8rem;color:rgba(255,255,255,0.3)">点击上方「新建密钥」创建</p></div>';
        return;
      }
      apiKeysList.innerHTML = json.data.map(k =>
        '<div class="api-key-item">'
        + '<div class="api-key-info">'
        + '<div class="api-key-name">' + esc(k.name) + '</div>'
        + '<div class="api-key-preview"><code>' + esc(k.key_preview) + '</code></div>'
        + '<div class="api-key-meta">'
        + '<span class="' + (k.enabled ? 'api-key-status-enabled' : 'api-key-status-disabled') + '">● ' + (k.enabled ? '启用' : '已禁用') + '</span>'
        + '<span>🕐 ' + (k.last_used_at ? fmtTime(k.last_used_at) : '从未使用') + '</span>'
        + '<span>📅 ' + fmtTime(k.created_at) + '</span>'
        + '</div></div>'
        + '<div class="api-key-actions">'
        + '<button class="kb-btn kb-btn-secondary key-toggle" data-id="' + k.id + '" data-on="' + k.enabled + '">' + (k.enabled ? '⏸ 禁用' : '▶ 启用') + '</button>'
        + '<button class="kb-btn kb-btn-danger key-del" data-id="' + k.id + '" data-name="' + esc(k.name) + '">🗑️ 删除</button>'
        + '</div></div>'
      ).join('');

      apiKeysList.querySelectorAll('.key-toggle').forEach(b =>
        b.addEventListener('click', async () => {
          const r = await fetch('/api/keys/' + b.dataset.id + '/toggle', { method: 'PATCH' });
          const j = await r.json();
          toast(j.success ? (j.data.enabled ? '✅ 已启用' : '⏸ 已禁用') : '❌ ' + j.error, !j.success);
          loadApiKeys();
        })
      );
      apiKeysList.querySelectorAll('.key-del').forEach(b =>
        b.addEventListener('click', async () => {
          if (!confirm('确定要删除密钥 "' + b.dataset.name + '" 吗？')) return;
          const r = await fetch('/api/keys/' + b.dataset.id, { method: 'DELETE' });
          const j = await r.json();
          if (j.success) toast('🗑️ 已删除');
          loadApiKeys();
        })
      );
    } catch (e) {
      apiKeysList.innerHTML = '<div class="kb-empty">❌ ' + esc(e.message) + '</div>';
    }
  }

  if (apiKeyCreateBtn) {
    apiKeyCreateBtn.addEventListener('click', () => {
      openModal('🔑 创建新密钥', '<div class="kb-modal-field"><label>密钥名称 *</label><input type="text" id="nkName" placeholder="例如：生产环境..." autofocus></div>', '✅ 创建', async () => {
        const name = document.getElementById('nkName').value.trim();
        if (!name) { toast('请输入名称', true); return null; }
        const r = await fetch('/api/keys', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
        const j = await r.json();
        if (!j.success) throw new Error(j.error);
        return j;
      });
    });
  }

  // ============================================
  // 自定义接口管理
  // ============================================
  async function loadEndpoints() {
    if (!endpointList) return;
    endpointList.innerHTML = '<div class="kb-empty">⏳ 加载中...</div>';
    try {
      const res = await fetch('/api/endpoints');
      const json = await res.json();
      if (!json.success || !json.data || json.data.length === 0) {
        endpointList.innerHTML = '<div class="kb-empty">🔌 暂无自定义接口，点击上方「添加接口」</div>';
        return;
      }
      endpointList.innerHTML = json.data.map(ep => {
        const mc = (ep.method || 'GET').toLowerCase();
        const hdrs = ep.headers ? (typeof ep.headers === 'string' ? ep.headers : JSON.stringify(ep.headers)) : '';
        return '<div class="endpoint-item">'
          + '<div class="endpoint-header">'
          + '<span class="api-method ' + mc + '">' + (ep.method || 'GET') + '</span>'
          + '<span class="endpoint-url" title="' + esc(ep.url) + '">' + esc(ep.url.length > 45 ? ep.url.substring(0, 45) + '...' : ep.url) + '</span>'
          + '</div>'
          + '<div class="endpoint-body">'
          + '<div class="endpoint-name">' + esc(ep.name) + '</div>'
          + '<div class="endpoint-desc">' + esc(ep.description || '') + '</div>'
          + '</div>'
          + '<div class="endpoint-actions">'
          + '<button class="kb-btn kb-btn-primary ep-call" data-id="' + ep.id + '" data-name="' + esc(ep.name) + '" data-url="' + esc(ep.url) + '" data-method="' + (ep.method || 'GET') + '" data-hdrs="' + esc(hdrs) + '" data-body="' + esc(ep.body_template || '') + '">▶ 调用</button>'
          + '<button class="kb-btn kb-btn-secondary ep-edit" data-id="' + ep.id + '" data-name="' + esc(ep.name) + '" data-url="' + esc(ep.url) + '" data-method="' + (ep.method || 'GET') + '" data-hdrs="' + esc(hdrs) + '" data-body="' + esc(ep.body_template || '') + '" data-desc="' + esc(ep.description || '') + '">✏️</button>'
          + '<button class="kb-btn kb-btn-danger ep-del" data-id="' + ep.id + '" data-name="' + esc(ep.name) + '">🗑️</button>'
          + '</div></div>';
      }).join('');

      endpointList.querySelectorAll('.ep-call').forEach(b => b.addEventListener('click', () => showCallForm(b.dataset)));
      endpointList.querySelectorAll('.ep-edit').forEach(b => b.addEventListener('click', () => showEpForm(b.dataset)));
      endpointList.querySelectorAll('.ep-del').forEach(b => b.addEventListener('click', async () => {
        if (!confirm('删除接口 "' + b.dataset.name + '" ？')) return;
        const r = await fetch('/api/endpoints/' + b.dataset.id, { method: 'DELETE' });
        const j = await r.json();
        if (j.success) toast('🗑️ 已删除'); else toast('❌ ' + j.error, true);
        loadEndpoints();
      }));
    } catch (e) {
      endpointList.innerHTML = '<div class="kb-empty">❌ ' + esc(e.message) + '</div>';
    }
  }

  // 接口编辑表单
  function showEpForm(data) {
    const isEdit = !!data.id;
    const methodOpts = ['GET','POST','PUT','PATCH','DELETE'].map(m =>
      '<option value="' + m + '"' + ((data.method||'GET') === m ? ' selected' : '') + '>' + m + '</option>'
    ).join('');
    const html = '<div class="kb-modal-field"><label>接口名称 *</label><input type="text" id="epName" value="' + esc(data.name || '') + '" placeholder="例：天气API"></div>'
      + '<div class="kb-modal-field"><label>URL *</label><input type="url" id="epUrl" value="' + esc(data.url || '') + '" placeholder="https://api.example.com/endpoint"></div>'
      + '<div class="kb-modal-field"><label>请求方法</label><select id="epMethod" style="width:100%;background:rgba(255,255,255,0.06);border:1px solid rgba(255,255,255,0.12);border-radius:10px;padding:10px 14px;color:#e0e0e0;font-size:0.9rem;font-family:inherit;outline:none">' + methodOpts + '</select></div>'
      + '<div class="kb-modal-field"><label>请求头 (JSON)</label><textarea id="epHdrs" rows="2" placeholder=\'{"Authorization":"Bearer xxx"}\'>' + esc(data.hdrs || '') + '</textarea></div>'
      + '<div class="kb-modal-field"><label>请求体模板 (JSON，支持 {变量})</label><textarea id="epBody" rows="3" placeholder=\'{"query":"{text}"}\'>' + esc(data.body || '') + '</textarea></div>'
      + '<div class="kb-modal-field"><label>描述</label><input type="text" id="epDesc" value="' + esc(data.desc || '') + '" placeholder="用途说明"></div>';

    openModal(isEdit ? '✏️ 编辑接口' : '🔌 添加接口', html, isEdit ? '💾 保存' : '✅ 添加', async () => {
      const name = document.getElementById('epName').value.trim();
      const url = document.getElementById('epUrl').value.trim();
      if (!name) { toast('请输入名称', true); return null; }
      if (!url) { toast('请输入 URL', true); return null; }
      const h = document.getElementById('epHdrs').value.trim();
      let ho = null;
      if (h) { try { ho = JSON.parse(h); } catch { toast('请求头格式错误', true); return null; } }
      const r = await fetch('/api/endpoints' + (isEdit ? '/' + data.id : ''), {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name, url, method: document.getElementById('epMethod').value,
          headers: ho, body_template: document.getElementById('epBody').value.trim() || null,
          description: document.getElementById('epDesc').value.trim() || null,
        }),
      });
      const j = await r.json();
      if (!j.success) throw new Error(j.error);
      return j;
    });
  }

  if (endpointAddBtn) {
    endpointAddBtn.addEventListener('click', () => showEpForm({}));
  }

  // 调用接口弹窗
  function showCallForm(data) {
    const hasBody = data.method === 'POST' || data.method === 'PUT' || data.method === 'PATCH';
    const html = '<div style="margin-bottom:12px;font-size:0.85rem;color:rgba(255,255,255,0.5)">'
      + '<span class="api-method ' + data.method.toLowerCase() + '" style="margin-right:8px">' + data.method + '</span>'
      + '<code style="font-size:0.8rem">' + esc(data.url) + '</code></div>'
      + '<div class="kb-modal-field"><label>变量 (JSON)</label><textarea id="cv" rows="2" placeholder=\'{"query":"搜索"}\'></textarea></div>'
      + (hasBody ? '<div class="kb-modal-field"><label>请求体 (覆盖模板)</label><textarea id="cb" rows="4" placeholder="' + esc(data.body || '') + '"></textarea></div>' : '')
      + '<div class="kb-modal-field"><label>额外请求头 (JSON)</label><textarea id="ch" rows="2" placeholder=\'{"X-Custom":"value"}\'></textarea></div>';

    openModal('▶ 调用: ' + esc(data.name), html, '🚀 发送', async () => {
      const bodyData = {};
      const v = document.getElementById('cv').value.trim();
      const h = document.getElementById('ch').value.trim();
      if (v) { try { bodyData.variables = JSON.parse(v); } catch { toast('❌ 变量格式错误，请检查 JSON', true); return null; } }
      if (h) { try { bodyData.headers = JSON.parse(h); } catch { toast('❌ 请求头格式错误，请检查 JSON', true); return null; } }
      if (hasBody) {
        const b = document.getElementById('cb').value.trim();
        if (b) { try { bodyData.body = JSON.parse(b); } catch { bodyData.body = b; } }
      }
      const r = await fetch('/api/endpoints/call/' + data.id, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(bodyData),
      });
      const j = await r.json();
      if (!j.success) throw new Error(j.error);
      return j;
    }, true);
  }

  // 显示调用结果
  function showCallResult(json) {
    const r = json.data.response;
    const ok = r.status >= 200 && r.status < 300;
    endpointResultSection.hidden = false;
    endpointResult.innerHTML = ''
      + '<div class="endpoint-result-status">HTTP <span style="color:' + (ok ? '#4ade80' : '#f87171') + ';font-weight:700">' + r.status + '</span> | 大小: ' + fmtSize(r.size) + '</div>'
      + '<div class="endpoint-result-section"><div class="endpoint-result-label">响应体</div>'
      + '<pre class="api-code" style="max-height:400px;overflow:auto">' + esc(r.parsed ? JSON.stringify(r.parsed, null, 2) : r.body || '(空)') + '</pre></div>'
      + (r.parseError ? '<div class="endpoint-result-section"><div class="endpoint-result-label">⚠️ ' + r.parseError + '</div></div>' : '');
    endpointResult.scrollIntoView({ behavior: 'smooth' });
  }

  // ============================================
  // 初始化和全局暴露
  // ============================================

  // 暴露给 knowledge.js 直接调用
  window._apiLoadKeys = loadApiKeys;
  window._apiLoadEndpoints = loadEndpoints;

  // 重写 openModal，使调用结果能显示
  const _origOpenModal = openModal;
  openModal = function(title, bodyHtml, btnText, onConfirm, stayOpen) {
    const origOnConfirm = onConfirm;
    _origOpenModal(title, bodyHtml, btnText, async () => {
      const result = await origOnConfirm();
      if (result && result.success && stayOpen) {
        showCallResult(result);
      }
      return result;
    }, stayOpen);
  };

  // 初始化
  if (apiBaseUrl) apiBaseUrl.textContent = window.location.origin;
  document.querySelectorAll('.api-code').forEach(el => {
    el.textContent = el.textContent.replace(/\{\{baseUrl\}\}/g, window.location.origin);
  });
  if (endpointResultCloseBtn) {
    endpointResultCloseBtn.addEventListener('click', () => { endpointResultSection.hidden = true; });
  }

  console.log('[API] 🔑 API 管理已加载 · 水印 jty');
})();
