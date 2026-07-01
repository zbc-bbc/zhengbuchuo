// ============================================
// 知识库 API 路由
// 支持上传、搜索、管理知识库
// 水印: jty
// ============================================

const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { pool } = require('../db/connection');
const { search, indexDocument, removeDocument, getDocuments, previewDocument } = require('../services/rag');
const { getStatus: modelStatus } = require('../services/embeddings');

// ---- 文件上传配置 ----
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');

// 确保上传目录存在
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + '-' + file.originalname);
  },
});

const fileFilter = (req, file, cb) => {
  // 支持常见文档格式
  const allowed = ['.txt', '.md', '.json', '.csv', '.html', '.js', '.py', '.java', '.css'];
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowed.includes(ext) || !ext) {
    cb(null, true);
  } else {
    cb(new Error(`不支持的文件格式: ${ext}，支持: ${allowed.join(', ')}`));
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
});

// ============================================
// 知识库 CRUD
// ============================================

/**
 * GET /api/knowledge/bases
 * 列出所有知识库
 */
router.get('/bases', async (req, res) => {
  try {
    const [rows] = await pool.execute(
      'SELECT id, name, description, doc_count, chunk_count, created_at, updated_at FROM knowledge_bases ORDER BY updated_at DESC'
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('[Knowledge] ❌ 获取知识库列表失败:', err.message);
    res.status(500).json({ success: false, error: '获取知识库列表失败' });
  }
});

/**
 * POST /api/knowledge/bases
 * 创建新知识库
 */
router.post('/bases', async (req, res) => {
  const { name, description } = req.body;

  if (!name || typeof name !== 'string' || name.trim().length === 0) {
    return res.status(400).json({ success: false, error: '知识库名称不能为空' });
  }

  try {
    const [result] = await pool.execute(
      'INSERT INTO knowledge_bases (name, description) VALUES (?, ?)',
      [name.trim(), description || '']
    );
    const [rows] = await pool.execute('SELECT * FROM knowledge_bases WHERE id = ?', [result.insertId]);
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('[Knowledge] ❌ 创建知识库失败:', err.message);
    res.status(500).json({ success: false, error: '创建知识库失败' });
  }
});

/**
 * GET /api/knowledge/bases/:id
 * 获取知识库详情
 */
router.get('/bases/:id', async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT * FROM knowledge_bases WHERE id = ?', [req.params.id]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: '知识库不存在' });
    }
    const kb = rows[0];

    // 获取文档列表
    const docs = await getDocuments(kb.id);

    res.json({
      success: true,
      data: { ...kb, documents: docs },
    });
  } catch (err) {
    console.error('[Knowledge] ❌ 获取知识库详情失败:', err.message);
    res.status(500).json({ success: false, error: '获取知识库详情失败' });
  }
});

/**
 * DELETE /api/knowledge/bases/:id
 * 删除知识库（级联删除所有块）
 */
router.delete('/bases/:id', async (req, res) => {
  try {
    const [result] = await pool.execute('DELETE FROM knowledge_bases WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, error: '知识库不存在' });
    }
    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    console.error('[Knowledge] ❌ 删除知识库失败:', err.message);
    res.status(500).json({ success: false, error: '删除知识库失败' });
  }
});

// ============================================
// 文档管理
// ============================================

/**
 * POST /api/knowledge/upload
 * 上传文档到知识库
 * FormData: kb_id, file
 */
router.post('/upload', (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ success: false, error: '文件大小超过限制 (10MB)' });
      }
      return res.status(400).json({ success: false, error: err.message });
    }
    if (err) {
      return res.status(400).json({ success: false, error: err.message });
    }
    next();
  });
}, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: '请选择文件' });
    }

    const kbId = parseInt(req.body.kb_id);
    if (!kbId) {
      // 清理已上传的文件
      fs.unlinkSync(req.file.path);
      return res.status(400).json({ success: false, error: '请指定知识库ID' });
    }

    // 检查知识库是否存在
    const [kbRows] = await pool.execute('SELECT id FROM knowledge_bases WHERE id = ?', [kbId]);
    if (kbRows.length === 0) {
      fs.unlinkSync(req.file.path);
      return res.status(404).json({ success: false, error: '知识库不存在' });
    }

    const fileName = req.file.originalname;
    const filePath = req.file.path;

    // 读取文件内容
    const content = fs.readFileSync(filePath, 'utf-8');
    if (!content || content.trim().length === 0) {
      fs.unlinkSync(filePath);
      return res.status(400).json({ success: false, error: '文件内容为空' });
    }

    // 返回立即响应，在后台进行索引
    res.json({
      success: true,
      data: {
        message: '文件上传成功，正在索引...',
        fileName,
        fileSize: req.file.size,
        kbId,
      },
    });

    // 后台异步索引（不阻塞响应）
    try {
      const result = await indexDocument(kbId, fileName, content, (current, total, chunkIdx) => {
        console.log(`[Knowledge] 📝 索引进度: ${current}/${total} 块 (文件: ${fileName})`);
      });
      console.log(`[Knowledge] ✅ "${fileName}" 索引完成: ${result.chunksCount}/${result.totalChunks} 块`);
    } catch (indexErr) {
      console.error(`[Knowledge] ❌ "${fileName}" 索引失败:`, indexErr.message);
    }
  } catch (err) {
    console.error('[Knowledge] ❌ 上传失败:', err.message);
    // 清理文件
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    if (!res.headersSent) {
      res.status(500).json({ success: false, error: '文件上传失败: ' + err.message });
    }
  }
});

/**
 * GET /api/knowledge/documents/:kbId
 * 获取知识库的文档列表
 */
router.get('/documents/:kbId', async (req, res) => {
  try {
    const docs = await getDocuments(parseInt(req.params.kbId));
    res.json({ success: true, data: docs });
  } catch (err) {
    res.status(500).json({ success: false, error: '获取文档列表失败' });
  }
});

/**
 * GET /api/knowledge/documents/:kbId/preview
 * 预览文档内容
 */
router.get('/documents/:kbId/preview', async (req, res) => {
  try {
    const { fileName } = req.query;
    if (!fileName) {
      return res.status(400).json({ success: false, error: '请指定文件名' });
    }
    const chunks = await previewDocument(parseInt(req.params.kbId), fileName);
    res.json({ success: true, data: chunks });
  } catch (err) {
    res.status(500).json({ success: false, error: '预览失败' });
  }
});

/**
 * DELETE /api/knowledge/documents/:kbId
 * 从知识库删除文档
 */
router.delete('/documents/:kbId', async (req, res) => {
  try {
    const { fileName } = req.query;
    if (!fileName) {
      return res.status(400).json({ success: false, error: '请指定文件名' });
    }
    const result = await removeDocument(parseInt(req.params.kbId), fileName);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, error: '删除文档失败' });
  }
});

// ============================================
// RAG 搜索
// ============================================

/**
 * POST /api/knowledge/search
 * 在知识库中搜索
 * Body: { query, kbId, topK }
 */
router.post('/search', async (req, res) => {
  const { query, kbId, topK } = req.body;

  if (!query || typeof query !== 'string' || query.trim().length === 0) {
    return res.status(400).json({ success: false, error: '搜索查询不能为空' });
  }

  if (!kbId) {
    return res.status(400).json({ success: false, error: '请指定知识库ID' });
  }

  try {
    const startTime = Date.now();
    const results = await search(query.trim(), parseInt(kbId), topK || 5);
    const elapsed = Date.now() - startTime;

    res.json({
      success: true,
      data: {
        query: query.trim(),
        kbId: parseInt(kbId),
        results,
        totalResults: results.length,
        timeMs: elapsed,
        modelInfo: modelStatus(),
      },
    });
  } catch (err) {
    console.error('[Knowledge] ❌ 搜索失败:', err.message);
    res.status(500).json({ success: false, error: '搜索失败: ' + err.message });
  }
});

/**
 * GET /api/knowledge/status
 * 获取知识库和模型状态
 */
router.get('/status', async (req, res) => {
  try {
    const [kbCount] = await pool.execute('SELECT COUNT(*) as count FROM knowledge_bases');
    const [chunkCount] = await pool.execute('SELECT COUNT(*) as count FROM knowledge_chunks');
    res.json({
      success: true,
      data: {
        knowledgeBases: kbCount[0].count,
        totalChunks: chunkCount[0].count,
        model: modelStatus(),
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: '获取状态失败' });
  }
});

module.exports = router;
