const mysql = require('mysql2/promise');
require('dotenv').config();

// MySQL 连接池
const pool = mysql.createPool({
  host:     process.env.DB_HOST || 'localhost',
  port:     parseInt(process.env.DB_PORT) || 3306,
  user:     process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'ai_chat',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4',
});

/**
 * 测试数据库连接
 */
async function testConnection() {
  try {
    const conn = await pool.getConnection();
    console.log('[DB] ✅ MySQL 连接成功');
    conn.release();
    return true;
  } catch (err) {
    console.error('[DB] ❌ MySQL 连接失败:', err.message);
    console.error('[DB] 请确保 MySQL 已启动，并执行 db/schema.sql 建表');
    return false;
  }
}

module.exports = { pool, testConnection };
