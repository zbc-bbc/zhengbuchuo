// ============================================
// API 密钥管理路由
// 创建、列出、吊销 API 密钥
// 水印: jty
// ============================================

const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { pool } = require('../db/connection');

/**
 * POST /api/keys
 * 创建新的 API 密钥
 * Body: { name: string }
 */
router.post('/', async (req, res) => {
  const { name } = req.body;

  if (!name || typeof name !== 'string' || name.trim().length === 0) {
    return res.status(400).json({ success: false, error: '密钥名称不能为空' });
  }

  try {
    // 生成唯一 API 密钥: sk- + 24字节随机hex
    const keyValue = 'sk-' + crypto.randomBytes(24).toString('hex');

    const [result] = await pool.execute(
      'INSERT INTO api_keys (key_value, name) VALUES (?, ?)',
      [keyValue, name.trim()]
    );

    res.status(201).json({
      success: true,
      data: {
        id: result.insertId,
        name: name.trim(),
        key: keyValue,
        createdAt: new Date().toISOString(),
      },
      message: '请立即保存密钥，创建后不再显示完整密钥',
    });
  } catch (err) {
    console.error('[API Keys] ❌ 创建失败:', err.message);
    res.status(500).json({ success: false, error: '创建 API 密钥失败' });
  }
});

/**
 * GET /api/keys
 * 列出所有 API 密钥（隐藏完整密钥）
 */
router.get('/', async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT id, name,
              CONCAT(LEFT(key_value, 8), '...', RIGHT(key_value, 4)) as key_preview,
              enabled, last_used_at, created_at
       FROM api_keys ORDER BY created_at DESC`
    );

    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('[API Keys] ❌ 列表获取失败:', err.message);
    res.status(500).json({ success: false, error: '获取密钥列表失败' });
  }
});

/**
 * DELETE /api/keys/:id
 * 吊销 API 密钥
 */
router.delete('/:id', async (req, res) => {
  try {
    const [result] = await pool.execute(
      'DELETE FROM api_keys WHERE id = ?',
      [req.params.id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, error: '密钥不存在' });
    }

    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    console.error('[API Keys] ❌ 删除失败:', err.message);
    res.status(500).json({ success: false, error: '吊销密钥失败' });
  }
});

/**
 * PATCH /api/keys/:id/toggle
 * 启用/禁用 API 密钥
 */
router.patch('/:id/toggle', async (req, res) => {
  try {
    const [rows] = await pool.execute(
      'SELECT id, enabled FROM api_keys WHERE id = ?',
      [req.params.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: '密钥不存在' });
    }

    const newStatus = rows[0].enabled ? 0 : 1;
    await pool.execute('UPDATE api_keys SET enabled = ? WHERE id = ?', [newStatus, req.params.id]);

    res.json({ success: true, data: { id: rows[0].id, enabled: !!newStatus } });
  } catch (err) {
    res.status(500).json({ success: false, error: '操作失败' });
  }
});

module.exports = router;
