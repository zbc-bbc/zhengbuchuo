const path = require('path');
const fs = require('fs');

let pipeline = null;
let extractor = null;
let modelLoaded = false;
let loadingPromise = null;

const CACHE_DIR = path.join(__dirname, '..', '.model_cache');

function preprocessChinese(text) {
  if (!text) return text;
  let result = text.replace(/([a-zA-Z0-9])([一-鿿])/g, '$1 $2');
  result = result.replace(/([一-鿿])([a-zA-Z0-9])/g, '$1 $2');
  result = result.replace(/([。，！？；：、])/g, '$1 ');
  return result;
}

async function loadModel() {
  if (modelLoaded) return true;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    try {
      console.log('[Embeddings] Loading vector model (all-MiniLM-L6-v2)...');
      const { pipeline: hfPipeline } = require('@xenova/transformers');
      pipeline = hfPipeline;
      extractor = await hfPipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {
        cache_dir: CACHE_DIR,
      });
      modelLoaded = true;
      console.log('[Embeddings] Model loaded (384-dim)');
      return true;
    } catch (err) {
      console.error('[Embeddings] Load failed:', err.message);
      pipeline = null;
      extractor = null;
      loadingPromise = null;
      throw err;
    }
  })();
  return loadingPromise;
}

async function generateEmbedding(text) {
  if (!text || typeof text !== 'string') throw new Error('Text is required');
  const processed = preprocessChinese(text);
  const maxLen = 2000;
  const truncated = processed.length > maxLen ? processed.substring(0, maxLen) : processed;
  try {
    await loadModel();
    const result = await extractor(truncated, { pooling: 'mean', normalize: true });
    return Array.from(result.data);
  } catch (err) {
    console.error('[Embeddings] Generation failed:', err.message);
    throw err;
  }
}

async function generateEmbeddings(texts, onProgress) {
  if (!texts || !Array.isArray(texts) || texts.length === 0) return [];
  const results = [];
  for (let i = 0; i < texts.length; i++) {
    try {
      const emb = await generateEmbedding(texts[i]);
      results.push(emb);
    } catch (err) {
      console.error('[Embeddings] Item ' + (i+1) + '/' + texts.length + ' failed:', err.message);
      results.push(null);
    }
    if (onProgress) onProgress(i + 1, texts.length);
  }
  return results;
}

function getStatus() {
  return {
    loaded: modelLoaded,
    loading: !!loadingPromise && !modelLoaded,
    dimensions: 384,
    model: 'Xenova/all-MiniLM-L6-v2 (+ Chinese N-gram hybrid)',
    cacheDir: CACHE_DIR,
  };
}

module.exports = { loadModel, generateEmbedding, generateEmbeddings, getStatus };
