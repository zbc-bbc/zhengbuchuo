// ============================================
// AI 对话服务 — 支持 OpenAI 兼容 API
// 支持：OpenAI / DeepSeek / 通义千问 / 零一万物 等
// 水印: jty
// ============================================

require('dotenv').config();

const API_KEY = process.env.AI_API_KEY;
const API_BASE = (process.env.AI_API_BASE || 'https://api.deepseek.com/v1').replace(/\/+$/, '');
const MODEL = process.env.AI_MODEL || 'deepseek-chat';

// 检测是否是占位符密钥
function isPlaceholderKey(key) {
  if (!key) return true;
  const placeholderPatterns = ['your_api_key', 'PLEASE_SET_YOUR', 'sk-你的'];
  return placeholderPatterns.some(p => key.includes(p));
}

/**
 * 向 AI 发送对话消息
 * @param {string} userMessage 用户消息
 * @param {Array<{role:'user'|'assistant',content:string}>} [history] 历史消息
 * @param {object} [options]
 * @param {string} [options.systemPrompt] 系统提示词
 * @param {number} [options.maxTokens] 最大回复长度
 * @param {number} [options.temperature] 温度 0-2
 * @returns {Promise<string>} AI 回复内容
 */
async function chat(userMessage, history = [], options = {}) {
  const {
    systemPrompt = '你是一个智能AI助手，用中文回答用户的问题。回答简洁清晰、有帮助。',
    maxTokens = 2048,
    temperature = 0.7,
  } = options;

  if (!API_KEY) {
    throw new Error('未配置 AI_API_KEY，请在 .env 文件中设置 API 密钥');
  }
  if (isPlaceholderKey(API_KEY)) {
    throw new Error('当前 AI_API_KEY 是占位符，请在 .env 中填入真实的 API 密钥。\n推荐用 DeepSeek (便宜好用): https://platform.deepseek.com/');
  }

  // 构建消息列表
  const messages = [{ role: 'system', content: systemPrompt }];

  // 历史消息（最多取最近 20 条，防止超出上下文）
  const recentHistory = history.slice(-20);
  for (const msg of recentHistory) {
    if (msg.role === 'user' || msg.role === 'assistant') {
      messages.push({ role: msg.role, content: msg.content });
    }
  }

  // 当前消息
  messages.push({ role: 'user', content: userMessage });

  console.log(`[AI] 🤖 请求模型: ${MODEL} | 消息数: ${messages.length}`);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000); // 60s 超时

  try {
    const res = await fetch(`${API_BASE}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${API_KEY}`,
      },
      body: JSON.stringify({
        model: MODEL,
        messages,
        max_tokens: maxTokens,
        temperature,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      let errMsg = `HTTP ${res.status}`;
      try {
        const errJson = JSON.parse(errBody);
        errMsg = errJson.error?.message || errJson.error || errMsg;
      } catch {}
      throw new Error(`AI API 请求失败: ${errMsg}`);
    }

    const json = await res.json();
    const reply = json.choices?.[0]?.message?.content;

    if (!reply) {
      throw new Error('AI 返回内容为空');
    }

    console.log(`[AI] ✅ 回复完成 | tokens: ${json.usage?.total_tokens || '?'}`);
    return reply;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * 测试 AI API 连接是否正常
 */
async function testConnection() {
  try {
    if (!API_KEY) return { ok: false, message: '未配置 API 密钥' };
    if (isPlaceholderKey(API_KEY)) return { ok: false, message: `请在 .env 中填入真实的 API 密钥（当前是占位符）` };

    const res = await fetch(`${API_BASE}/models`, {
      headers: { Authorization: `Bearer ${API_KEY}` },
    });

    if (res.ok) {
      return { ok: true, message: `已连接 ${API_BASE}，模型: ${MODEL}` };
    }

    // 有些平台 /models 可能权限不同，用简单 chat 测试
    const reply = await chat('回复"ok"', [], { maxTokens: 10 });
    return { ok: true, message: `已连接 ${API_BASE}，模型: ${MODEL}` };
  } catch (err) {
    return { ok: false, message: `连接失败: ${err.message}` };
  }
}

module.exports = { chat, testConnection, MODEL, API_BASE };
