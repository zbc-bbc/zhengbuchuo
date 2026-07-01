// ============================================
// 自定义 API 接口管理路由
// 支持 CRUD + 代理调用外部 API
// 水印: jty
// ============================================

const express = require('express');
const router = express.Router();
const https = require('https');
const http = require('http');
const { pool } = require('../db/connection');

/**
 * 解析 URL（兼容无协议写法）
 */
function parseUrl(url) {
  if (!url) return null;
  if (!/^https?:\/\//i.test(url)) {
    url = 'https://' + url;
  }
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

/**
 * 代理调用外部 API
 */
function callExternalApi(method, urlStr, headers, body) {
  return new Promise((resolve, reject) => {
    const parsed = parseUrl(urlStr);
    if (!parsed) return reject(new Error('URL 格式错误'));

    const isHttps = parsed.protocol === 'https:';
    const options = {
      hostname: parsed.hostname,
      port: parsed.port || (isHttps ? 443 : 80),
      path: parsed.pathname + parsed.search,
      method: method || 'GET',
      headers: { 'User-Agent': 'RAG-KB-API/1.0' },
      timeout: 15000,
    };

    // 合并自定义请求头
    if (headers && typeof headers === 'object') {
      Object.assign(options.headers, headers);
    }

    if (body) {
      if (typeof body === 'object' && !Buffer.isBuffer(body)) {
        body = JSON.stringify(body);
        if (!options.headers['Content-Type']) {
          options.headers['Content-Type'] = 'application/json';
        }
      }
      options.headers['Content-Length'] = Buffer.byteLength(body);
    }

    const lib = isHttps ? https : http;
    const req = lib.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        // 尝试解析 JSON
        let parsed = null;
        let parseError = null;
        try {
          parsed = JSON.parse(data);
        } catch {
          parseError = '响应不是 JSON 格式';
        }

        resolve({
          status: res.statusCode,
          statusText: res.statusMessage,
          headers: res.headers,
          body: data.substring(0, 100000), // 限制 100KB
          parsed,
          parseError,
          size: data.length,
        });
      });
    });

    req.on('error', (err) => reject(new Error('请求失败: ' + err.message)));
    req.on('timeout', () => { req.destroy(); reject(new Error('请求超时 (15s)')); });

    if (body) req.write(body);
    req.end();
  });
}

// ============================================
// 接口管理 CRUD
// ============================================

/**
 * GET /api/endpoints
 * 列出所有自定义接口
 */
router.get('/', async (req, res) => {
  try {
    const [rows] = await pool.execute(
      'SELECT id, name, url, method, headers, body_template, description, created_at, updated_at FROM api_endpoints ORDER BY updated_at DESC'
    );
    res.json({ success: true, data: rows });
  } catch (err) {
    console.error('[Endpoints] ❌ 获取列表失败:', err.message);
    res.status(500).json({ success: false, error: '获取接口列表失败' });
  }
});

/**
 * POST /api/endpoints
 * 创建自定义接口
 */
router.post('/', async (req, res) => {
  const { name, url, method, headers, body_template, description } = req.body;

  if (!name || typeof name !== 'string' || name.trim().length === 0) {
    return res.status(400).json({ success: false, error: '接口名称不能为空' });
  }
  if (!url || typeof url !== 'string' || url.trim().length === 0) {
    return res.status(400).json({ success: false, error: '接口 URL 不能为空' });
  }

  // 验证 URL 格式
  const parsed = parseUrl(url);
  if (!parsed) {
    return res.status(400).json({ success: false, error: 'URL 格式不正确' });
  }

  try {
    const [result] = await pool.execute(
      'INSERT INTO api_endpoints (name, url, method, headers, body_template, description) VALUES (?, ?, ?, ?, ?, ?)',
      [
        name.trim(),
        url.trim(),
        (method || 'GET').toUpperCase(),
        headers ? JSON.stringify(headers) : null,
        body_template || null,
        description || null,
      ]
    );

    const [rows] = await pool.execute('SELECT * FROM api_endpoints WHERE id = ?', [result.insertId]);
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('[Endpoints] ❌ 创建失败:', err.message);
    res.status(500).json({ success: false, error: '创建接口失败' });
  }
});

/**
 * PUT /api/endpoints/:id
 * 更新自定义接口
 */
router.put('/:id', async (req, res) => {
  const { name, url, method, headers, body_template, description } = req.body;

  try {
    const [existing] = await pool.execute('SELECT id, name, url FROM api_endpoints WHERE id = ?', [req.params.id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, error: '接口不存在' });
    }

    if (url) {
      const parsed = parseUrl(url);
      if (!parsed) return res.status(400).json({ success: false, error: 'URL 格式不正确' });
    }

    await pool.execute(
      'UPDATE api_endpoints SET name = ?, url = ?, method = ?, headers = ?, body_template = ?, description = ? WHERE id = ?',
      [
        name || existing[0].name,
        url || existing[0].url,
        (method || 'GET').toUpperCase(),
        headers ? JSON.stringify(headers) : null,
        body_template || null,
        description || null,
        req.params.id,
      ]
    );

    const [rows] = await pool.execute('SELECT * FROM api_endpoints WHERE id = ?', [req.params.id]);
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    console.error('[Endpoints] ❌ 更新失败:', err.message);
    res.status(500).json({ success: false, error: '更新接口失败' });
  }
});

/**
 * DELETE /api/endpoints/:id
 * 删除自定义接口
 */
router.delete('/:id', async (req, res) => {
  try {
    const [result] = await pool.execute('DELETE FROM api_endpoints WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, error: '接口不存在' });
    }
    res.json({ success: true, data: { deleted: true } });
  } catch (err) {
    res.status(500).json({ success: false, error: '删除接口失败' });
  }
});

// ============================================
// 执行调用自定义接口
// ============================================

/**
 * POST /api/endpoints/call/:id
 * 调用自定义接口
 * Body: { variables?: object, headers?: object, body?: any }
 */
router.post('/call/:id', async (req, res) => {
  try {
    const [rows] = await pool.execute('SELECT * FROM api_endpoints WHERE id = ?', [req.params.id]);
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: '接口不存在' });
    }

    const endpoint = rows[0];
    const { variables, headers: extraHeaders, body: customBody } = req.body || {};

    // 1. 处理 URL 中的变量占位符
    let url = endpoint.url;
    if (variables && typeof variables === 'object') {
      for (const [key, value] of Object.entries(variables)) {
        url = url.replace(new RegExp('\\{' + key + '\\}', 'g'), encodeURIComponent(String(value)));
      }
    }

    // 2. 合并请求头
    let mergedHeaders = {};
    if (endpoint.headers) {
      if (typeof endpoint.headers === 'string') {
        try { mergedHeaders = JSON.parse(endpoint.headers); } catch {}
      } else {
        mergedHeaders = { ...endpoint.headers };
      }
    }
    if (extraHeaders && typeof extraHeaders === 'object') {
      Object.assign(mergedHeaders, extraHeaders);
    }

    // 3. 处理请求体
    let body = customBody;
    if (!body && endpoint.body_template) {
      // 如果有变量的模板替换
      let template = endpoint.body_template;
      if (variables && typeof variables === 'object') {
        for (const [key, value] of Object.entries(variables)) {
          template = template.replace(new RegExp('\\{' + key + '\\}', 'g'), String(value));
        }
      }
      try {
        body = JSON.parse(template);
      } catch {
        body = template;
      }
    }

    // 4. 发起调用
    const result = await callExternalApi(endpoint.method, url, mergedHeaders, body);

    res.json({
      success: true,
      data: {
        endpointId: endpoint.id,
        endpointName: endpoint.name,
        url: url,
        method: endpoint.method,
        response: result,
      },
    });
  } catch (err) {
    console.error('[Endpoints] ❌ 调用失败:', err.message);
    res.status(500).json({
      success: false,
      error: '调用接口失败: ' + err.message,
    });
  }
});

module.exports = router;
