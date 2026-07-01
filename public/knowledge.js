// ============================================
// RAG 知识库 - 前端交互逻辑
// 支持上传、管理、语义搜索
// 水印: jty
// ============================================

(function () {
  'use strict';

  // ---- DOM 引用 ----
  const $ = (id) => document.getElementById(id);
  const $$ = (sel) => document.querySelectorAll(sel);

  const tabChatBtn = $('tabChatBtn');
  const tabKbBtn = $('tabKbBtn');
  const tabChat = $('tabChat');
  const tabKnowledge = $('tabKnowledge');

  const kbSelect = $('kbSelect');
  const kbCreateBtn = $('kbCreateBtn');
  const kbDeleteBtn = $('kbDeleteBtn');
  const kbStats = $('kbStats');
  const uploadDropzone = $('uploadDropzone');
  const fileInput = $('fileInput');
  const uploadProgress = $('uploadProgress');
  const progressFill = $('progressFill');
  const progressText = $('progressText');
  const kbDocList = $('kbDocList');
  const kbDocCount = $('kbDocCount');
  const kbSearchInput = $('kbSearchInput');
  const kbSearchBtn = $('kbSearchBtn');
  const kbSearchStatus = $('kbSearchStatus');
  const kbResults = $('kbResults');

  const API_BASE = '/api/knowledge';

  // ---- 状态 ----
  let currentKbId = null;
  let kbList = [];
  let isUploading = false;
  let isSearching = false;
  let searchResults = [];

  // ============================================
  // Toast 通知
  // ============================================
  function showToast(message, isError = false) {
    const existing = document.querySelector('.kb-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = `kb-toast${isError ? ' error' : ''}`;
    toast.textContent = message;
    document.body.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.3s';
      setTimeout(() => toast.remove(), 300);
    }, 3000);
  }

  // ============================================
  // Tab 切换
  // ============================================
  function switchTab(tabName) {
    $$('.tab-btn').forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === tabName));
    $$('.tab-content').forEach((el) => el.classList.toggle('active', el.id === `tab${tabName.charAt(0).toUpperCase() + tabName.slice(1)}`));

    // 切换到不同标签时的刷新
    if (tabName === 'knowledge') {
      loadKbList();
    } else if (tabName === 'api') {
      // 直接调用全局暴露的 API 加载函数
      if (typeof window._apiLoadKeys === 'function') window._apiLoadKeys();
      if (typeof window._apiLoadEndpoints === 'function') window._apiLoadEndpoints();
    }
  }

  tabChatBtn.addEventListener('click', () => switchTab('chat'));
  tabKbBtn.addEventListener('click', () => switchTab('knowledge'));
  const tabApiBtn = document.getElementById('tabApiBtn');
  if (tabApiBtn) tabApiBtn.addEventListener('click', () => switchTab('api'));

  // ============================================
  // 知识库管理
  // ============================================

  /** 加载知识库列表 */
  async function loadKbList() {
    try {
      const res = await fetch(`${API_BASE}/bases`);
      const json = await res.json();
      if (!json.success) throw new Error(json.error);

      kbList = json.data || [];

      // 生成选项
      kbSelect.innerHTML = '<option value="">-- 请选择或创建知识库 --</option>';
      kbList.forEach((kb) => {
        const opt = document.createElement('option');
        opt.value = kb.id;
        opt.textContent = `${kb.name} (${kb.doc_count} 文档, ${kb.chunk_count} 块)`;
        kbSelect.appendChild(opt);
      });

      // 如果当前选中的知识库仍在列表中，保持选中
      if (currentKbId && kbList.some((kb) => kb.id === currentKbId)) {
        kbSelect.value = currentKbId;
      } else {
        currentKbId = null;
        kbSelect.value = '';
        kbDeleteBtn.disabled = true;
        kbStats.textContent = '未选择知识库';
        renderDocList([]);
      }

      // 刷新当前知识库信息
      if (currentKbId) {
        refreshKbInfo();
      }
    } catch (err) {
      console.error('[KB] ❌ 加载知识库列表失败:', err.message);
    }
  }

  /** 选择知识库 */
  kbSelect.addEventListener('change', () => {
    const id = parseInt(kbSelect.value);
    if (id) {
      currentKbId = id;
      kbDeleteBtn.disabled = false;
      refreshKbInfo();
    } else {
      currentKbId = null;
      kbDeleteBtn.disabled = true;
      kbStats.textContent = '未选择知识库';
      renderDocList([]);
      kbResults.innerHTML = '';
    }
  });

  /** 刷新当前知识库信息 */
  async function refreshKbInfo() {
    if (!currentKbId) return;

    try {
      const res = await fetch(`${API_BASE}/bases/${currentKbId}`);
      const json = await res.json();
      if (!json.success || !json.data) throw new Error(json.error);

      const kb = json.data;
      kbStats.textContent = `📊 ${kb.doc_count} 个文档 · ${kb.chunk_count} 个文本块 · ${kb.description || '无描述'}`;

      const docs = kb.documents || [];
      renderDocList(docs);
    } catch (err) {
      console.error('[KB] ❌ 刷新知识库信息失败:', err.message);
    }
  }

  /** 创建知识库 */
  kbCreateBtn.addEventListener('click', () => {
    showCreateModal();
  });

  function showCreateModal() {
    // 创建模态框
    const overlay = document.createElement('div');
    overlay.className = 'kb-modal-overlay';

    overlay.innerHTML = `
      <div class="kb-modal">
        <h3>📚 创建新知识库</h3>
        <div class="kb-modal-field">
          <label>知识库名称 *</label>
          <input type="text" id="newKbName" placeholder="例如：产品文档、技术手册..." autofocus>
        </div>
        <div class="kb-modal-field">
          <label>描述（可选）</label>
          <textarea id="newKbDesc" rows="3" placeholder="知识库的用途说明..."></textarea>
        </div>
        <div class="kb-modal-actions">
          <button class="kb-btn kb-btn-secondary" id="modalCancelBtn">取消</button>
          <button class="kb-btn kb-btn-primary" id="modalConfirmBtn">✅ 创建</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const nameInput = overlay.querySelector('#newKbName');
    const descInput = overlay.querySelector('#newKbDesc');
    const cancelBtn = overlay.querySelector('#modalCancelBtn');
    const confirmBtn = overlay.querySelector('#modalConfirmBtn');

    const close = () => overlay.remove();

    cancelBtn.addEventListener('click', close);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close();
    });

    nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') confirmBtn.click();
    });

    confirmBtn.addEventListener('click', async () => {
      const name = nameInput.value.trim();
      if (!name) {
        showToast('请输入知识库名称', true);
        nameInput.focus();
        return;
      }

      try {
        const res = await fetch(`${API_BASE}/bases`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, description: descInput.value.trim() }),
        });
        const json = await res.json();
        if (!json.success) throw new Error(json.error);

        showToast(`✅ 知识库 "${name}" 创建成功`);
        close();
        await loadKbList();

        // 自动选中新创建的知识库
        kbSelect.value = json.data.id;
        kbSelect.dispatchEvent(new Event('change'));
      } catch (err) {
        showToast(`❌ 创建失败: ${err.message}`, true);
      }
    });

    // 聚焦
    setTimeout(() => nameInput.focus(), 100);
  }

  /** 删除知识库 */
  kbDeleteBtn.addEventListener('click', async () => {
    if (!currentKbId) return;

    const kb = kbList.find((k) => k.id === currentKbId);
    const name = kb ? kb.name : '此知识库';
    if (!confirm(`确定要删除"${name}"吗？\n所有文档和索引数据将被永久删除！`)) return;

    try {
      const res = await fetch(`${API_BASE}/bases/${currentKbId}`, { method: 'DELETE' });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);

      showToast(`🗑️ 知识库已删除`);
      currentKbId = null;
      await loadKbList();
      renderDocList([]);
      kbResults.innerHTML = '';
    } catch (err) {
      showToast(`❌ 删除失败: ${err.message}`, true);
    }
  });

  // ============================================
  // 文档列表渲染
  // ============================================

  function renderDocList(docs) {
    if (!docs || docs.length === 0) {
      if (currentKbId) {
        kbDocList.innerHTML = '<div class="kb-empty">📭 知识库为空，请上传文档</div>';
        kbDocCount.textContent = '0 个文档';
      } else {
        kbDocList.innerHTML = '<div class="kb-empty">请先选择知识库</div>';
        kbDocCount.textContent = '';
      }
      return;
    }

    kbDocCount.textContent = `${docs.length} 个文档`;

    kbDocList.innerHTML = docs
      .map(
        (doc) => `
        <div class="kb-doc-item">
          <div class="kb-doc-name">
            <span>📄</span>
            <span title="${escapeHtml(doc.file_name)}">${escapeHtml(doc.file_name)}</span>
          </div>
          <div class="kb-doc-meta">${doc.chunk_count} 块 · ${formatTime(doc.indexed_at)}</div>
          <button class="kb-doc-delete" data-file="${escapeHtml(doc.file_name)}" title="删除文档">✕</button>
        </div>
      `
      )
      .join('');

    // 绑定删除事件
    kbDocList.querySelectorAll('.kb-doc-delete').forEach((btn) => {
      btn.addEventListener('click', () => deleteDocument(btn.dataset.file));
    });
  }

  /** 删除文档 */
  async function deleteDocument(fileName) {
    if (!currentKbId) return;
    if (!confirm(`确定要从知识库中删除"${fileName}"吗？`)) return;

    try {
      const res = await fetch(`${API_BASE}/documents/${currentKbId}?fileName=${encodeURIComponent(fileName)}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      showToast(`🗑️ "${fileName}" 已删除`);
      await refreshKbInfo();
    } catch (err) {
      showToast(`❌ 删除失败: ${err.message}`, true);
    }
  }

  // ============================================
  // 文件上传
  // ============================================

  // 点击上传
  uploadDropzone.addEventListener('click', () => {
    if (!currentKbId) {
      showToast('请先选择一个知识库', true);
      return;
    }
    fileInput.click();
  });

  // 拖拽上传
  uploadDropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadDropzone.classList.add('drag-over');
  });

  uploadDropzone.addEventListener('dragleave', () => {
    uploadDropzone.classList.remove('drag-over');
  });

  uploadDropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadDropzone.classList.remove('drag-over');
    if (!currentKbId) {
      showToast('请先选择一个知识库', true);
      return;
    }
    const files = e.dataTransfer.files;
    if (files.length > 0) {
      uploadFile(files[0]);
    }
  });

  fileInput.addEventListener('change', () => {
    if (fileInput.files.length > 0) {
      uploadFile(fileInput.files[0]);
      fileInput.value = '';
    }
  });

  /** 上传文件 */
  async function uploadFile(file) {
    if (!currentKbId) {
      showToast('请先选择一个知识库', true);
      return;
    }

    if (isUploading) {
      showToast('正在上传中，请稍候...', true);
      return;
    }

    // 检查文件大小
    const maxSize = 10 * 1024 * 1024; // 10MB
    if (file.size > maxSize) {
      showToast('文件超过 10MB 限制', true);
      return;
    }

    // 检查文件类型
    const allowedExts = ['.txt', '.md', '.json', '.csv', '.html', '.js', '.py', '.java', '.css', '.xml', '.yaml', '.yml'];
    const ext = '.' + file.name.split('.').pop().toLowerCase();
    if (!allowedExts.includes(ext)) {
      showToast(`不支持 ${ext} 格式`, true);
      return;
    }

    isUploading = true;

    // 显示上传进度
    uploadProgress.hidden = false;
    progressFill.style.width = '10%';
    progressText.textContent = `正在上传 ${file.name}...`;

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('kb_id', currentKbId);

      const xhr = new XMLHttpRequest();

      const result = await new Promise((resolve, reject) => {
        xhr.upload.addEventListener('progress', (e) => {
          if (e.lengthComputable) {
            const pct = Math.round((e.loaded / e.total) * 80) + 10;
            progressFill.style.width = pct + '%';
            progressText.textContent = `上传中 ${Math.round((e.loaded / e.total) * 100)}% ...`;
          }
        });

        xhr.addEventListener('load', () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            resolve(JSON.parse(xhr.responseText));
          } else {
            try {
              reject(new Error(JSON.parse(xhr.responseText).error || `HTTP ${xhr.status}`));
            } catch {
              reject(new Error(`HTTP ${xhr.status}`));
            }
          }
        });

        xhr.addEventListener('error', () => reject(new Error('网络错误')));
        xhr.addEventListener('abort', () => reject(new Error('上传取消')));

        xhr.open('POST', `${API_BASE}/upload`);
        xhr.send(formData);
      });

      if (result.success) {
        progressFill.style.width = '90%';
        progressText.textContent = `✅ ${file.name} 上传成功，正在索引...`;

        // 等待几秒让后端完成索引
        setTimeout(async () => {
          progressFill.style.width = '100%';
          progressText.textContent = `✅ ${file.name} 索引完成！`;
          showToast(`✅ "${file.name}" 已添加到知识库`);

          await refreshKbInfo();

          setTimeout(() => {
            uploadProgress.hidden = true;
            progressFill.style.width = '0%';
          }, 1500);
        }, 2000);
      }
    } catch (err) {
      progressFill.style.width = '100%';
      progressFill.style.background = 'linear-gradient(90deg, #ff6b6b, #ee5a24)';
      progressText.textContent = `❌ 上传失败: ${err.message}`;
      showToast(`❌ 上传失败: ${err.message}`, true);

      setTimeout(() => {
        uploadProgress.hidden = true;
        progressFill.style.width = '0%';
        progressFill.style.background = '';
      }, 3000);
    } finally {
      isUploading = false;
    }
  }

  // ============================================
  // RAG 语义搜索
  // ============================================

  /** 执行搜索 */
  async function performSearch() {
    const query = kbSearchInput.value.trim();

    if (!query) {
      showToast('请输入搜索内容', true);
      kbSearchInput.focus();
      return;
    }

    if (!currentKbId) {
      showToast('请先选择一个知识库', true);
      return;
    }

    if (isSearching) return;

    isSearching = true;
    kbSearchBtn.disabled = true;
    kbSearchStatus.hidden = false;
    kbSearchStatus.className = 'kb-search-status loading';
    kbSearchStatus.textContent = '⏳ 正在向量化查询并搜索知识库...';
    kbResults.innerHTML = '';

    try {
      const res = await fetch(`${API_BASE}/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, kbId: currentKbId, topK: 5 }),
      });

      const json = await res.json();
      if (!json.success) throw new Error(json.error);

      const data = json.data;
      searchResults = data.results || [];

      kbSearchStatus.className = 'kb-search-status';
      kbSearchStatus.textContent = `✅ 搜索完成 (${data.timeMs}ms) · 找到 ${data.totalResults} 个相关结果`;

      renderSearchResults(searchResults, query);

    } catch (err) {
      kbSearchStatus.className = 'kb-search-status';
      kbSearchStatus.textContent = `❌ 搜索失败`;
      kbResults.innerHTML = `<div class="kb-empty-results">😵 搜索出错：${escapeHtml(err.message)}</div>`;
      showToast(`❌ 搜索失败: ${err.message}`, true);
    } finally {
      isSearching = false;
      kbSearchBtn.disabled = false;
    }
  }

  kbSearchBtn.addEventListener('click', performSearch);

  kbSearchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      performSearch();
    }
  });

  /** 渲染搜索结果 */
  function renderSearchResults(results, query) {
    if (!results || results.length === 0) {
      kbResults.innerHTML = `
        <div class="kb-empty-results">
          <p style="font-size:1.5rem;margin-bottom:8px">🔍</p>
          <p>未找到相关结果</p>
          <p style="font-size:0.8rem;margin-top:4px;color:rgba(255,255,255,0.3)">
            尝试更换关键词，或上传更多文档
          </p>
        </div>
      `;
      return;
    }

    kbResults.innerHTML = results
      .map(
        (r, i) => `
        <div class="kb-result-item">
          <div class="kb-result-header">
            <div class="kb-result-source">
              #${i + 1} · 📄 ${escapeHtml(r.fileName)} · 块 ${r.chunkIndex}
            </div>
            <div class="kb-result-score ${getScoreClass(r.score)}">
              ${getScoreIcon(r.score)} ${(r.score * 100).toFixed(1)}%
            </div>
          </div>
          <div class="kb-result-content">${escapeHtml(r.content)}</div>
          <div class="kb-result-info">
            <span>📊 匹配度: ${(r.score * 100).toFixed(2)}%</span>
            <span>🆔 块 #${r.chunkIndex}</span>
          </div>
        </div>
      `
      )
      .join('');
  }

  /** 获取分数对应的 CSS 类 */
  function getScoreClass(score) {
    if (score >= 0.7) return 'score-high';
    if (score >= 0.4) return 'score-medium';
    return 'score-low';
  }

  /** 获取分数对应的图标 */
  function getScoreIcon(score) {
    if (score >= 0.8) return '🟢';
    if (score >= 0.6) return '🟡';
    if (score >= 0.4) return '🟠';
    return '🔴';
  }

  // ============================================
  // 工具函数
  // ============================================

  function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function formatTime(dateStr) {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    const now = new Date();
    const diff = now - d;

    if (diff < 60000) return '刚刚';
    if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;

    return d.toLocaleDateString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  // ============================================
  // 初始化
  // ============================================

  // 页面加载后，延迟加载知识库列表
  setTimeout(() => {
    loadKbList();
  }, 500);

  // 全局暴露切换 tab 功能
  window.switchToKnowledgeTab = () => switchTab('knowledge');

  console.log('[KB] 📚 RAG 知识库已加载 · 水印 jty');

})();
