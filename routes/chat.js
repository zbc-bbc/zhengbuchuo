// ============================================
// AI 对话 API 路由
// 集成真实 AI API（OpenAI / DeepSeek 等）
// 水印: jty
// ============================================

const express = require('express');
const router = express.Router();
const { chat, testConnection } = require('../services/ai');

/**
 * POST /api/chat
 * 发送消息并获取 AI 回复
 * Body: { message: string, conversationId?: number, history?: Array }
 */
router.post('/', async (req, res) => {
  const { message, history } = req.body;

  // 参数校验
  if (!message || typeof message !== 'string' || message.trim().length === 0) {
    return res.status(400).json({
      success: false,
      error: '消息不能为空',
    });
  }

  if (message.length > 10000) {
    return res.status(400).json({
      success: false,
      error: '消息过长，请控制在 10000 字符以内',
    });
  }

  console.log(`[Chat] 💬 收到消息: "${message.substring(0, 60)}..."`);

  try {
    const reply = await chat(message.trim(), history || []);

    res.json({
      success: true,
      data: {
        reply,
        conversationId: req.body.conversationId || Date.now(),
        timestamp: new Date().toISOString(),
      },
    });
  } catch (err) {
    console.error('[Chat] ❌ 错误:', err.message);

    // 区分用户配置错误和服务器错误
    if (err.message.includes('未配置 AI_API_KEY')) {
      return res.status(400).json({
        success: false,
        error: '系统未配置 AI API 密钥',
        message: '请在 .env 中设置 AI_API_KEY，可选用 OpenAI / DeepSeek / 通义千问等',
      });
    }

    if (err.message.includes('401') || err.message.includes('401')) {
      return res.status(502).json({
        success: false,
        error: 'API 密钥无效或已过期',
      });
    }

    res.status(500).json({
      success: false,
      error: `AI 回复失败: ${err.message}`,
    });
  }
});

/**
 * POST /api/chat/test
 * 测试 AI API 连接
 */
router.post('/test', async (req, res) => {
  const result = await testConnection();
  res.json({ success: result.ok, data: result });
});

module.exports = router;
