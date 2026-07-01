const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// ============================================
// AI 对话服务 + RAG 知识库 - 后端 API
// 水印: jty
// ============================================

// ---- 中间件 ----
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// ---- 静态文件服务（前端） ----
app.use(express.static(path.join(__dirname, 'public')));
// 上传文件目录也暴露为静态资源（预览用）
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ---- API 路由 ----
const chatRouter = require('./routes/chat');
const messagesRouter = require('./routes/messages');
const knowledgeRouter = require('./routes/knowledge');
const apiKeysRouter = require('./routes/apiKeys');
const apiV1Router = require('./routes/apiV1');
const apiAuth = require('./middleware/apiAuth');
const apiEndpointsRouter = require('./routes/apiEndpoints');

app.use('/api/chat', chatRouter);
app.use('/api/messages', messagesRouter);
app.use('/api/knowledge', knowledgeRouter);
app.use('/api/keys', apiKeysRouter);
app.use('/api/endpoints', apiEndpointsRouter);
app.use('/api/v1', apiAuth, apiV1Router);

/**
 * GET /api/status
 * 健康检查接口
 */
app.get('/api/status', (req, res) => {
  res.json({
    success: true,
    data: {
      name: 'AI Chat Service',
      version: '1.0.0',
      watermark: 'jty',
      timestamp: new Date().toISOString(),
    },
  });
});

// ---- 启动服务器 ----
app.listen(PORT, () => {
  console.log('='.repeat(50));
  console.log('  🤖 AI 对话服务已启动');
  console.log(`  🌐 地址: http://localhost:${PORT}`);
  console.log('  📚 RAG 知识库已集成');
  console.log('  🔑 API v1 已开放 (需 API Key)');
  console.log(`  💧 水印: jty`);
  console.log('='.repeat(50));

  // 检测 AI API 连接状态
  setTimeout(async () => {
    try {
      const { testConnection, MODEL, API_BASE } = require('./services/ai');
      const result = await testConnection();
      if (result.ok) {
        console.log(`  🤖 AI 模型: ${MODEL} (${API_BASE})`);
      } else {
        console.log(`  ⚠️  AI 未配置: ${result.message}`);
        console.log(`     配置方式见 .env 文件`);
      }
    } catch (err) {
      // 静默处理
    }
  }, 500);

  // 后台初始化向量模型（不阻塞启动）
  setTimeout(async () => {
    try {
      const { loadModel } = require('./services/embeddings');
      await loadModel();
    } catch (err) {
      // 模型加载失败会在使用时再次尝试
    }
  }, 1000);
});
