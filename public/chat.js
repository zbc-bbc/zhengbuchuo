// ============================================
// AI 对话 - 前端交互逻辑
// 水印: jty
// ============================================

(function () {
  'use strict';

  // ---- DOM 引用 ----
  const chatMessages = document.getElementById('chatMessages');
  const chatForm = document.getElementById('chatForm');
  const messageInput = document.getElementById('messageInput');
  const sendBtn = document.getElementById('sendBtn');
  const clearBtn = document.getElementById('clearBtn');

  // ---- 状态 ----
  let isSending = false;
  const API_BASE = '/api';

  // ============================================
  // 工具函数
  // ============================================

  /** 获取当前时间字符串 */
  function now() {
    return new Date().toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  /** 滚动到底部 */
  function scrollToBottom() {
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  // ============================================
  // 消息渲染
  // ============================================

  /**
   * 添加一条消息到聊天界面
   * @param {'user' | 'assistant'} role 消息角色
   * @param {string} content 消息内容
   * @param {boolean} [isError] 是否为错误消息
   */
  function appendMessage(role, content, isError) {
    const div = document.createElement('div');
    div.className = `message ${role}`;

    const avatar = document.createElement('div');
    avatar.className = 'avatar';
    avatar.textContent = role === 'user' ? '🧑' : '🤖';

    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    if (isError) bubble.classList.add('error-message');

    const p = document.createElement('p');
    p.textContent = content;
    bubble.appendChild(p);

    const time = document.createElement('span');
    time.className = 'time';
    time.textContent = now();
    bubble.appendChild(time);

    div.appendChild(avatar);
    div.appendChild(bubble);
    chatMessages.appendChild(div);
    scrollToBottom();
  }

  /**
   * 显示/移除"正在输入"指示器
   * @param {boolean} show
   */
  function toggleTyping(show) {
    const existing = document.getElementById('typingIndicator');
    if (existing) existing.remove();

    if (!show) return;

    const div = document.createElement('div');
    div.id = 'typingIndicator';
    div.className = 'message assistant';

    const avatar = document.createElement('div');
    avatar.className = 'avatar';
    avatar.textContent = '🤖';

    const bubble = document.createElement('div');
    bubble.className = 'bubble';

    const indicator = document.createElement('div');
    indicator.className = 'typing-indicator';
    for (let i = 0; i < 3; i++) {
      const dot = document.createElement('span');
      indicator.appendChild(dot);
    }

    bubble.appendChild(indicator);
    div.appendChild(avatar);
    div.appendChild(bubble);
    chatMessages.appendChild(div);
    scrollToBottom();
  }

  // ============================================
  // API 调用
  // ============================================

  /**
   * 发送消息到后端
   * @param {string} message
   * @returns {Promise<{reply: string}>}
   */
  async function sendMessage(message) {
    const res = await fetch(`${API_BASE}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: '请求失败' }));
      throw new Error(err.error || `HTTP ${res.status}`);
    }

    const json = await res.json();
    if (!json.success) {
      throw new Error(json.error || '服务器返回错误');
    }

    return json.data;
  }

  // ============================================
  // 事件处理
  // ============================================

  /** 发送消息 */
  async function handleSend() {
    const text = messageInput.value.trim();
    if (!text || isSending) return;

    // 清空输入框
    messageInput.value = '';
    messageInput.style.height = 'auto';

    // 显示用户消息
    appendMessage('user', text);

    // 显示打字指示器
    toggleTyping(true);
    isSending = true;
    sendBtn.disabled = true;

    try {
      const data = await sendMessage(text);
      toggleTyping(false);
      appendMessage('assistant', data.reply);
    } catch (err) {
      toggleTyping(false);
      appendMessage('assistant', `抱歉，出了一点问题：${err.message}`, true);
    } finally {
      isSending = false;
      sendBtn.disabled = false;
      messageInput.focus();
    }
  }

  /** 清空对话 */
  function handleClear() {
    if (chatMessages.children.length <= 1) return; // 只剩欢迎语，不用清

    // 保留第一条欢迎消息
    while (chatMessages.children.length > 1) {
      chatMessages.lastElementChild.remove();
    }
    // 如果有 loading 指示器也移除
    const typing = document.getElementById('typingIndicator');
    if (typing) typing.remove();
  }

  /** 自动调整输入框高度 */
  function autoResize() {
    messageInput.style.height = 'auto';
    messageInput.style.height = Math.min(messageInput.scrollHeight, 120) + 'px';
  }

  // ============================================
  // 绑定事件
  // ============================================

  // 表单提交
  chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    handleSend();
  });

  // Enter 发送（Shift+Enter 换行）
  messageInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  });

  // 自动伸缩
  messageInput.addEventListener('input', autoResize);

  // 清空按钮
  clearBtn.addEventListener('click', handleClear);

  // 聚焦输入框
  window.addEventListener('load', () => {
    messageInput.focus();
  });

  // Ctrl+Shift+K 快捷键清空
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && e.key === 'K') {
      e.preventDefault();
      handleClear();
    }
  });

})();
