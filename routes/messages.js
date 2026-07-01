const express = require('express');
const router = express.Router();

// ============================================
// 消息历史管理 API（后续对接 MySQL）
// 水印: jty
// ============================================

/**
 * GET /api/messages/:conversationId
 * 获取指定对话的消息列表
 */
router.get('/:conversationId', async (req, res) => {
  const { conversationId } = req.params;

  try {
    // TODO: 从 MySQL 查询消息
    // const [rows] = await pool.execute(
    //   'SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC',
    //   [conversationId]
    // );

    res.json({
      success: true,
      data: {
        conversationId: Number(conversationId),
        messages: [],  // 后续从数据库读取
      },
    });
  } catch (err) {
    console.error('[Messages] ❌ 错误:', err.message);
    res.status(500).json({ success: false, error: '获取消息失败' });
  }
});

/**
 * DELETE /api/messages/:id
 * 撤回/删除单条消息
 */
router.delete('/:id', async (req, res) => {
  const { id } = req.params;

  try {
    // TODO: UPDATE messages SET status = 0 WHERE id = ?
    res.json({ success: true, data: { id: Number(id), deleted: true } });
  } catch (err) {
    console.error('[Messages] ❌ 错误:', err.message);
    res.status(500).json({ success: false, error: '删除消息失败' });
  }
});

module.exports = router;
