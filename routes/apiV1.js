// ============================================
// 外部 API v1 路由
// 需要 API Key 认证
// 水印: jty
// ============================================

const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const rateLimit = require('express-rate-limit');
const { pool } = require('../db/connection');
const { search, indexDocument, getDocuments } = require('../services/rag');
const { getStatus: modelStatus } = require('../services/embeddings');

// ---- 频率限制：每个 IP 每分钟最多 30 次 ----
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { success: false, error: '请求过于频繁，请稍后再试 (30次/分钟)' },
  standardHeaders: true,
  legacyHeaders: false,
});

router.use(apiLimiter);

// ---- 上传配置 ----
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const upload = multer({
  dest: UPLOAD_DIR,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['.txt', '.md', '.json', '.csv', '.html', '.js', '.py', '.java', '.css'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) return cb(null, true);
    cb(new Error('不支持的文件格式: ' + ext));
  },
});

// ============================================
// API v1 端点
// ============================================

/**
 * POST /api/v1/search
 * RAG 语义搜索
 * Body: { query, kbId, topK }
 */
router.post('/search', async (req, res) => {
  const { query, kb_id, kbId, topK } = req.body;

  const q = query || '';
  const kId = kbId || kb_id;
  const k = topK || 5;

  if (!q || typeof q !== 'string' || q.trim().length === 0) {
    return res.status(400).json({ success: false, error: 'query 不能为空' });
  }
  if (!kId) {
    return res.status(400).json({ success: false, error: 'kbId 不能为空' });
  }

  try {
    const startTime = Date.now();
    const results = await search(q.trim(), parseInt(kId), parseInt(k));
    const elapsed = Date.now() - startTime;

    res.json({
      success: true,
      data: {
        query: q.trim(),
        kbId: parseInt(kId),
        results: results.map(r => ({
          fileName: r.fileName,
          chunkIndex: r.chunkIndex,
          content: r.content,
          score: r.score,
          matchPercent: (r.score * 100).toFixed(2) + '%',
        })),
        totalResults: results.length,
        timeMs: elapsed,
      },
    });
  } catch (err) {
    console.error('[API v1] ❌ 搜索失败:', err.message);
    res.status(500).json({ success: false, error: '搜索失败' });
  }
});

/**
 * GET /api/v1/bases
 * 列出知识库
 */
router.get('/bases', async (req, res) => {
  try {
    const [rows] = await pool.execute(
      'SELECT id, name, description, doc_count, chunk_count, created_at, updated_at FROM knowledge_bases ORDER BY updated_at DESC'
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, error: '获取知识库列表失败' });
  }
});

/**
 * GET /api/v1/bases/:id/docs
 * 获取知识库文档列表
 */
router.get('/bases/:id/docs', async (req, res) => {
  try {
    const docs = await getDocuments(parseInt(req.params.id));
    res.json({ success: true, data: docs });
  } catch (err) {
    res.status(500).json({ success: false, error: '获取文档列表失败' });
  }
});

/**
 * POST /api/v1/upload
 * 上传文档到知识库
 * FormData: file, kb_id
 */
router.post('/upload', (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err) return res.status(400).json({ success: false, error: err.message || '上传失败' });
    next();
  });
}, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: '请提供文件' });
    }

    const kbId = parseInt(req.body.kb_id || req.body.kbId);
    if (!kbId) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ success: false, error: '请指定 kb_id' });
    }

    const [kbRows] = await pool.execute('SELECT id FROM knowledge_bases WHERE id = ?', [kbId]);
    if (kbRows.length === 0) {
      fs.unlinkSync(req.file.path);
      return res.status(404).json({ success: false, error: '知识库不存在' });
    }

    const fileName = req.file.originalname;
    const content = fs.readFileSync(req.file.path, 'utf-8');

    if (!content || content.trim().length === 0) {
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ success: false, error: '文件内容为空' });
    }

    // 后台异步索引
    indexDocument(kbId, fileName, content).then(result => {
      console.log('[API v1] ✅ 索引完成:', fileName, result.chunksCount + '/' + result.totalChunks + ' 块');
    }).catch(err => {
      console.error('[API v1] ❌ 索引失败:', fileName, err.message);
    });

    res.status(201).json({
      success: true,
      data: { fileName, fileSize: req.file.size, kbId, status: 'indexing' },
    });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    res.status(500).json({ success: false, error: '上传失败' });
  }
});

/**
 * GET /api/v1/status
 * 服务状态
 */
router.get('/status', async (req, res) => {
  try {
    const [kbCount] = await pool.execute('SELECT COUNT(*) as c FROM knowledge_bases');
    const [chunkCount] = await pool.execute('SELECT COUNT(*) as c FROM knowledge_chunks');
    res.json({
      success: true,
      data: {
        service: 'RAG Knowledge Base API v1',
        version: '1.0.0',
        knowledgeBases: kbCount[0].c,
        totalChunks: chunkCount[0].c,
        model: modelStatus().loaded ? 'loaded' : 'loading',
        authenticatedAs: req.apiKey ? req.apiKey.name : 'unknown',
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: '获取状态失败' });
  }
});

module.exports = router;
