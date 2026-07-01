const { pool } = require('../db/connection');
const { generateEmbedding, loadModel } = require('./embeddings');

const CHUNK_SIZE = 500;
const CHUNK_OVERLAP = 50;
const DEFAULT_TOP_K = 5;

function extractChineseNGrams(text, n) {
  if (!text) return new Set();
  const chars = text.replace(/[\s\n\r\t]+/g, '');
  const grams = new Set();
  for (let i = 0; i <= chars.length - n; i++) {
    grams.add(chars.substring(i, i + n));
  }
  return grams;
}

/** 查询覆盖度：查询的n-gram有多少出现在文档中 */
function queryCoverage(queryGrams, docGrams) {
  if (queryGrams.size === 0) return 0;
  let matched = 0;
  for (const g of queryGrams) {
    if (docGrams.has(g)) matched++;
  }
  return matched / queryGrams.size;
}

/** Dice系数：2*|A∩B|/(|A|+|B|)，比Jaccard更适合短文本 */
function diceSimilarity(setA, setB) {
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection++;
  }
  return (2 * intersection) / (setA.size + setB.size);
}

/** 提取英文关键词 */
function extractEnglishKeywords(text) {
  const matches = text.match(/[a-zA-Z0-9_+-]{2,}/g);
  return matches ? matches.map(m => m.toLowerCase()) : [];
}

/** 英文关键词匹配度 */
function keywordMatch(queryKw, docText) {
  if (!queryKw || queryKw.length === 0) return 0;
  const lower = docText.toLowerCase();
  let matched = 0;
  for (const kw of queryKw) {
    if (lower.includes(kw)) matched++;
  }
  return matched / queryKw.length;
}

/** 字符串重叠率：查询字符串直接出现在文档中的比例 */
function substringOverlap(query, doc) {
  if (!query || !doc) return 0;
  const q = query.replace(/\s/g, '');
  const d = doc.replace(/\s/g, '');
  // 最长公共子串匹配
  let maxLen = 0;
  for (let i = 0; i < q.length; i++) {
    for (let j = i + 1; j <= q.length; j++) {
      const sub = q.substring(i, j);
      if (sub.length > maxLen && d.includes(sub)) {
        maxLen = sub.length;
      }
    }
  }
  return q.length === 0 ? 0 : maxLen / q.length;
}

function hybridSimilarity(vecA, vecB, textA, textB) {
  // 1. 向量（语义）
  const vecSim = cosineSimilarity(vecA, vecB);

  // 2. N-gram Dice系数（中文匹配）
  const qBi = extractChineseNGrams(textA, 2);
  const dBi = extractChineseNGrams(textB, 2);
  const qTri = extractChineseNGrams(textA, 3);
  const dTri = extractChineseNGrams(textB, 3);
  const qTetra = extractChineseNGrams(textA, 4);
  const dTetra = extractChineseNGrams(textB, 4);

  const biDice = diceSimilarity(qBi, dBi);
  const triDice = diceSimilarity(qTri, dTri);
  const tetraDice = diceSimilarity(qTetra, dTetra);
  const ngramDice = biDice * 0.1 + triDice * 0.25 + tetraDice * 0.65;

  // 3. 查询覆盖度
  const biCov = queryCoverage(qBi, dBi);
  const triCov = queryCoverage(qTri, dTri);
  const tetraCov = queryCoverage(qTetra, dTetra);
  const ngramCov = biCov * 0.15 + triCov * 0.3 + tetraCov * 0.55;

  // 4. 子串重叠（精确匹配）
  const substrScore = substringOverlap(textA, textB);

  // 5. 英文关键词
  const kwScore = keywordMatch(extractEnglishKeywords(textA), textB);

  // 混合加权
  const ngramScore = ngramDice * 0.35 + ngramCov * 0.35 + substrScore * 0.20 + kwScore * 0.10;
  return vecSim * 0.05 + ngramScore * 0.95;
}

function chunkText(text, chunkSize, overlap) {
  chunkSize = chunkSize || CHUNK_SIZE;
  overlap = overlap || CHUNK_OVERLAP;
  if (!text || typeof text !== 'string') return [];
  const cleaned = text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!cleaned) return [];
  const chunks = [];
  const len = cleaned.length;
  if (len <= chunkSize) return [{ index: 0, content: cleaned }];
  let start = 0, idx = 0;
  while (start < len) {
    let end = Math.min(start + chunkSize, len);
    if (end < len) {
      const paraBreak = cleaned.lastIndexOf('\n\n', end);
      const sentBreak = Math.max(
        cleaned.lastIndexOf('。', end), cleaned.lastIndexOf('！', end),
        cleaned.lastIndexOf('？', end), cleaned.lastIndexOf('\n', end)
      );
      if (paraBreak > start && end - paraBreak < 100) end = paraBreak + 1;
      else if (sentBreak > start && end - sentBreak < 80) end = sentBreak + 1;
    }
    const content = cleaned.substring(start, end).trim();
    if (content) chunks.push({ index: idx++, content });
    start = Math.max(start + chunkSize - overlap, start + 1);
    if (start >= len) break;
  }
  return chunks;
}

function cosineSimilarity(vecA, vecB) {
  if (!vecA || !vecB || vecA.length !== vecB.length) return 0;
  let dot = 0, nA = 0, nB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dot += vecA[i] * vecB[i];
    nA += vecA[i] * vecA[i];
    nB += vecB[i] * vecB[i];
  }
  const denom = Math.sqrt(nA) * Math.sqrt(nB);
  return denom === 0 ? 0 : dot / denom;
}

async function search(query, kbId, topK) {
  topK = topK || DEFAULT_TOP_K;
  if (!query || typeof query !== 'string' || query.trim().length === 0) return [];

  const queryEmb = await generateEmbedding(query.trim());
  const [rows] = await pool.execute(
    'SELECT id, kb_id, file_name, chunk_index, content, embedding FROM knowledge_chunks WHERE kb_id = ?',
    [kbId]
  );
  if (!rows || rows.length === 0) return [];

  const scored = [];
  for (const row of rows) {
    try {
      let emb = row.embedding;
      if (typeof emb === 'string') emb = JSON.parse(emb);
      if (emb && Array.isArray(emb)) {
        const score = hybridSimilarity(queryEmb, emb, query.trim(), row.content, 0.4);
        scored.push({
          id: row.id, kbId: row.kb_id, fileName: row.file_name,
          chunkIndex: row.chunk_index, content: row.content,
          score: parseFloat(score.toFixed(4)),
          vectorScore: parseFloat(cosineSimilarity(queryEmb, emb).toFixed(4)),
        });
      }
    } catch (err) {
      console.warn('[RAG] Skip chunk #' + row.id);
    }
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}

async function indexDocument(kbId, fileName, content, onProgress) {
  if (!kbId || !fileName || !content) throw new Error('Missing params');
  await loadModel();
  const chunks = chunkText(content);
  if (chunks.length === 0) throw new Error('Content empty after chunking');
  console.log('[RAG] "' + fileName + '" -> ' + chunks.length + ' chunks');
  let successCount = 0;
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    try {
      const embedding = await generateEmbedding(chunk.content);
      await pool.execute(
        'INSERT INTO knowledge_chunks (kb_id, file_name, chunk_index, content, embedding, token_count) VALUES (?, ?, ?, ?, ?, ?)',
        [kbId, fileName, chunk.index, chunk.content, JSON.stringify(embedding), Math.ceil(chunk.content.length / 4)]
      );
      successCount++;
    } catch (err) {
      console.error('[RAG] Chunk #' + chunk.index + ' failed:', err.message);
    }
    if (onProgress) onProgress(i + 1, chunks.length, chunk.index);
  }
  await pool.execute(
    'UPDATE knowledge_bases SET doc_count = doc_count + 1, chunk_count = chunk_count + ? WHERE id = ?',
    [successCount, kbId]
  );
  return { chunksCount: successCount, totalChunks: chunks.length, success: successCount === chunks.length };
}

async function removeDocument(kbId, fileName) {
  const [result] = await pool.execute('DELETE FROM knowledge_chunks WHERE kb_id = ? AND file_name = ?', [kbId, fileName]);
  const [cnt] = await pool.execute('SELECT COUNT(*) as c FROM knowledge_chunks WHERE kb_id = ?', [kbId]);
  await pool.execute('UPDATE knowledge_bases SET chunk_count = ? WHERE id = ?', [cnt[0].c, kbId]);
  return { deleted: result.affectedRows > 0 };
}

async function getDocuments(kbId) {
  const [rows] = await pool.execute(
    'SELECT DISTINCT file_name, COUNT(*) as chunk_count, MIN(created_at) as indexed_at FROM knowledge_chunks WHERE kb_id = ? GROUP BY file_name ORDER BY indexed_at DESC',
    [kbId]
  );
  return rows;
}

module.exports = { chunkText, cosineSimilarity, hybridSimilarity, search, indexDocument, removeDocument, getDocuments };
