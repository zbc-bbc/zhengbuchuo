-- ============================================
-- AI 对话项目 - MySQL 建表语句
-- 水印: jty
-- ============================================

-- 创建数据库（如果不存在）
CREATE DATABASE IF NOT EXISTS ai_chat
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_unicode_ci;

USE ai_chat;

-- --------------------------------------------
-- 1. 用户表 (users)
--    存储用户信息
-- --------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  username   VARCHAR(50)  NOT NULL UNIQUE COMMENT '用户名',
  nickname   VARCHAR(100) DEFAULT NULL COMMENT '昵称',
  password   VARCHAR(255) NOT NULL COMMENT '密码（哈希）',
  email      VARCHAR(100) DEFAULT NULL COMMENT '邮箱',
  avatar     VARCHAR(255) DEFAULT NULL COMMENT '头像URL',
  status     TINYINT      DEFAULT 1  COMMENT '状态: 1=正常, 0=禁用',
  created_at DATETIME     DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_username (username),
  INDEX idx_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='用户表 | jty';

-- --------------------------------------------
-- 2. 对话记录表 (conversations)
--    存储每一次对话会话
-- --------------------------------------------
CREATE TABLE IF NOT EXISTS conversations (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  user_id    INT          NOT NULL COMMENT '所属用户',
  title      VARCHAR(200) DEFAULT '新对话' COMMENT '对话标题',
  model      VARCHAR(50)  DEFAULT 'default' COMMENT '使用的AI模型',
  status     TINYINT      DEFAULT 1  COMMENT '状态: 1=进行中, 0=已归档',
  created_at DATETIME     DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_user_id (user_id),
  INDEX idx_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='对话记录表 | jty';

-- --------------------------------------------
-- 3. 消息表 (messages)
--    存储对话中的每一条消息
-- --------------------------------------------
CREATE TABLE IF NOT EXISTS messages (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  conversation_id INT          NOT NULL COMMENT '所属对话',
  role            ENUM('user', 'assistant', 'system') NOT NULL COMMENT '消息角色',
  content         TEXT         NOT NULL COMMENT '消息内容',
  tokens_used     INT          DEFAULT NULL COMMENT '消耗的token数',
  status          TINYINT      DEFAULT 1  COMMENT '状态: 1=正常, 0=已撤回',
  created_at      DATETIME     DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  INDEX idx_conversation_id (conversation_id),
  INDEX idx_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='消息表 | jty';

-- --------------------------------------------
-- 4. API 访问日志表 (api_logs)
--    记录对 API 的调用情况
-- --------------------------------------------
CREATE TABLE IF NOT EXISTS api_logs (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  user_id       INT          DEFAULT NULL COMMENT '调用用户',
  endpoint      VARCHAR(100) NOT NULL COMMENT 'API 端点',
  method        VARCHAR(10)  NOT NULL COMMENT '请求方法',
  request_body  JSON         DEFAULT NULL COMMENT '请求体',
  response_code INT          DEFAULT NULL COMMENT '响应状态码',
  ip_address    VARCHAR(45)  DEFAULT NULL COMMENT '客户端IP',
  duration_ms   INT          DEFAULT NULL COMMENT '处理耗时(ms)',
  created_at    DATETIME     DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_user_id (user_id),
  INDEX idx_endpoint (endpoint),
  INDEX idx_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='API访问日志表 | jty';

-- --------------------------------------------
-- 5. 知识库表 (knowledge_bases)
--    存储知识库信息
-- --------------------------------------------
CREATE TABLE IF NOT EXISTS knowledge_bases (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(200) NOT NULL COMMENT '知识库名称',
  description TEXT         DEFAULT NULL COMMENT '知识库描述',
  doc_count   INT          DEFAULT 0  COMMENT '文档数量',
  chunk_count INT          DEFAULT 0  COMMENT '分块数量',
  created_at  DATETIME     DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME     DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='知识库表 | jty';

-- --------------------------------------------
-- 6. 知识库文档块表 (knowledge_chunks)
--    存储文档的文本块及其向量嵌入
-- --------------------------------------------
CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  kb_id       INT          NOT NULL COMMENT '所属知识库',
  file_name   VARCHAR(255) NOT NULL COMMENT '来源文件名',
  chunk_index INT          NOT NULL COMMENT '块序号',
  content     TEXT         NOT NULL COMMENT '文本内容',
  embedding   JSON         DEFAULT NULL COMMENT '向量嵌入 (384维浮点数组)',
  token_count INT          DEFAULT NULL COMMENT 'token数量',
  created_at  DATETIME     DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (kb_id) REFERENCES knowledge_bases(id) ON DELETE CASCADE,
  INDEX idx_kb_id (kb_id),
  INDEX idx_file_name (file_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='知识库文档块表 | jty';

-- --------------------------------------------
-- 7. API 密钥表 (api_keys)
--    存储用于外部 API 访问的密钥
-- --------------------------------------------
CREATE TABLE IF NOT EXISTS api_keys (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  key_value   VARCHAR(128) NOT NULL UNIQUE COMMENT 'API密钥',
  name        VARCHAR(100) NOT NULL COMMENT '密钥名称',
  enabled     TINYINT      DEFAULT 1  COMMENT '是否启用 1=是 0=否',
  last_used_at DATETIME     DEFAULT NULL COMMENT '最后使用时间',
  created_at  DATETIME     DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_key (key_value)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='API密钥表 | jty';

-- --------------------------------------------
-- 8. 自定义 API 接口表 (api_endpoints)
--    存储用户自由添加的外部 API 接口配置
-- --------------------------------------------
CREATE TABLE IF NOT EXISTS api_endpoints (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(200) NOT NULL COMMENT '接口名称',
  url           VARCHAR(1024) NOT NULL COMMENT '接口URL',
  method        VARCHAR(10) DEFAULT 'GET' COMMENT '请求方法',
  headers       JSON DEFAULT NULL COMMENT '自定义请求头',
  body_template TEXT DEFAULT NULL COMMENT '请求体模板(JSON)',
  description   TEXT DEFAULT NULL COMMENT '接口描述',
  created_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  COMMENT='自定义API接口表 | jty';

-- --------------------------------------------
-- 8. 测试数据（示例用户）
-- --------------------------------------------
INSERT INTO users (username, nickname, password, email) VALUES
  ('admin', '管理员', '$2b$10$dummy_hash_for_demo', 'admin@example.com'),
  ('demo',  '演示用户', '$2b$10$dummy_hash_for_demo', 'demo@example.com');
