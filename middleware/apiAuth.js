// ============================================
// API 密钥认证中间件
// 验证 Bearer Token，支持内外网区分
// 水印: jty
// ============================================

const { pool } = require('../db/connection');

/**
 * API 密钥认证中间件
 * 要求请求头包含 Authorization: Bearer <api_key>
 */
async function apiAuth(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return res.status(401).json({
      success: false,
      error: '缺少认证信息',
      message: '请在请求头中添加 Authorization: Bearer <your_api_key>',
    });
  }

  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') {
    return res.status(401).json({
      success: false,
      error: '认证格式错误',
      message: '格式应为: Authorization: Bearer <your_api_key>',
    });
  }

  const apiKey = parts[1].trim();
  if (!apiKey || apiKey.length < 8) {
    return res.status(401).json({
      success: false,
      error: '无效的 API 密钥',
    });
  }

  try {
    const [rows] = await pool.execute(
      'SELECT id, name, enabled FROM api_keys WHERE key_value = ?',
      [apiKey]
    );

    if (rows.length === 0) {
      return res.status(403).json({
        success: false,
        error: 'API 密钥不存在',
      });
    }

    const key = rows[0];
    if (!key.enabled) {
      return res.status(403).json({
        success: false,
        error: 'API 密钥已被吊销',
      });
    }

    // 更新最后使用时间
    await pool.execute(
      'UPDATE api_keys SET last_used_at = NOW() WHERE id = ?',
      [key.id]
    );

    // 将密钥信息注入请求
    req.apiKey = {
      id: key.id,
      name: key.name,
    };

    next();
  } catch (err) {
    console.error('[Auth] ❌ 认证失败:', err.message);
    res.status(500).json({ success: false, error: '认证服务错误' });
  }
}

module.exports = apiAuth;
