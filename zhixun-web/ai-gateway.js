// OpenAI 兼容模型网关
// 所有密钥只从环境变量读取，不写入项目文件。
// 未配置 OPENAI_API_KEY 时保持模拟行为，并给出明确提示。
const fs = require('fs');
const path = require('path');

const BASE_URL = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
const API_KEY = process.env.OPENAI_API_KEY || '';
const CHAT_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL || 'dall-e-3';
const VIDEO_MODEL = process.env.OPENAI_VIDEO_MODEL || '';
const REQUEST_TIMEOUT = Number(process.env.LLM_TIMEOUT_MS || 120000);

const STATUS = {
  pending: 'pending',
  queued: 'queued',
  generating: 'generating_plans',
  success: 'success',
  failed: 'failed',
};

function configured() {
  return Boolean(API_KEY);
}

function modelList(type) {
  if (!configured()) return [];
  const models = [];
  if (type !== 'video') {
    models.push({
      value: CHAT_MODEL,
      label: CHAT_MODEL,
      type: 'text',
      status: 'available',
      priceTag: '1x',
      companyName: '',
    });
  }
  if (type === 'image' || !type) {
    models.push({
      value: IMAGE_MODEL,
      label: IMAGE_MODEL,
      type: 'image',
      status: 'available',
      priceTag: '1x',
      companyName: '',
      graphicOnly: true,
    });
  }
  if (VIDEO_MODEL && (type === 'video' || !type)) {
    models.push({
      value: VIDEO_MODEL,
      label: VIDEO_MODEL,
      type: 'video',
      status: 'available',
      priceTag: '1x',
      companyName: '',
    });
  }
  return models;
}

async function upstream(pathname, body, { stream = false, signal } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
  if (signal) signal.addEventListener('abort', () => controller.abort(), { once: true });
  try {
    const res = await fetch(`${BASE_URL}${pathname}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${API_KEY}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`模型服务返回 ${res.status}: ${text.slice(0, 300)}`);
    }
    return stream ? res.body : await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function writeEvent(res, event) {
  res.write(`${JSON.stringify(event)} `);
}

// 文本对话：把 OpenAI 的 SSE 增量转换为前端约定的空格分隔 JSON 事件。
async function streamChat(res, { content, model, history = [], thinking = false, signal }) {
  const messages = [];
  if (thinking) {
    messages.push({ role: 'system', content: '请先简短说明思路，再给出最终答案。' });
  }
  for (const item of history.slice(-12)) {
    if (item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string') {
      messages.push({ role: item.role, content: item.content });
    }
  }
  messages.push({ role: 'user', content: String(content || '') });

  res.writeHead(200, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
  });

  if (!configured()) {
    writeEvent(res, { type: 'error', message: '未配置模型密钥：请设置环境变量 OPENAI_API_KEY 后重启服务。' });
    writeEvent(res, { type: 'finish', finish_reason: 'error' });
    res.end();
    return;
  }

  let body;
  try {
    body = await upstream('/chat/completions', {
      model: model || CHAT_MODEL,
      messages,
      stream: true,
      temperature: 0.7,
    }, { stream: true, signal });
  } catch (err) {
    writeEvent(res, { type: 'error', message: `模型服务调用失败：${err.message}` });
    writeEvent(res, { type: 'finish', finish_reason: 'error' });
    res.end();
    return;
  }

  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let full = '';
  let sentThinking = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const data = trimmed.slice(5).trim();
        if (data === '[DONE]') continue;
        try {
          const json = JSON.parse(data);
          const delta = json.choices?.[0]?.delta?.content || '';
          if (!delta) continue;
          if (thinking && !sentThinking) {
            writeEvent(res, { type: 'thinking', text: '正在思考…' });
            sentThinking = true;
          }
          full += delta;
          writeEvent(res, { type: 'message', text: delta });
        } catch { /* 忽略非 JSON 行 */ }
      }
    }
  } finally {
    try { reader.releaseLock(); } catch { /* 流已关闭 */ }
  }
  writeEvent(res, { type: 'finish', finish_reason: 'stop', text: full });
  res.end();
}

function dataUriToLocal(uri, assetsDir, prefix) {
  const m = /^data:image\/([a-zA-Z0-9]+);base64,(.+)$/s.exec(uri || '');
  if (!m) return null;
  const ext = m[1].toLowerCase().replace('jpeg', 'jpg');
  const name = `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  fs.mkdirSync(path.join(assetsDir, 'generated'), { recursive: true });
  fs.writeFileSync(path.join(assetsDir, 'generated', name), Buffer.from(m[2], 'base64'));
  return `/generated/${name}`;
}

async function runImageTask(task, assetsDir, saveDb) {
  try {
    const payload = {
      model: task.model || IMAGE_MODEL,
      prompt: task.prompt,
      n: Math.max(1, Number(task.count) || 1),
      size: task.size || '1024x1024',
      response_format: 'b64_json',
    };
    if (task.referenceImage) payload.image = task.referenceImage;
    const result = await upstream('/images/generations', payload);
    const images = (result.data || []).map((item, i) => {
      const url = item.b64_json
        ? dataUriToLocal(`data:image/png;base64,${item.b64_json}`, assetsDir, `img-${i}`)
        : item.url;
      return { imageStatus: 'success', imageUrl: url, aspectRatio: task.aspectRatio || '1:1' };
    });
    task.status = STATUS.success;
    task.generatedImages = images;
  } catch (err) {
    task.status = STATUS.failed;
    task.error = err.message;
    task.generatedImages = (task.generatedImages || []).map((g) => ({ ...g, imageStatus: 'failed' }));
  }
  saveDb();
}

async function runVideoTask(task, assetsDir, saveDb) {
  if (!VIDEO_MODEL) {
    task.status = STATUS.failed;
    task.error = '未配置 OPENAI_VIDEO_MODEL，无法生成视频。';
    saveDb();
    return;
  }
  try {
    const result = await upstream('/videos/generations', {
      model: task.model || VIDEO_MODEL,
      prompt: task.prompt,
      seconds: Number(task.duration) || 5,
      size: task.size || '720p',
    });
    task.status = STATUS.success;
    task.remoteTaskId = result.id;
    task.generatedVideos = [{
      videoStatus: 'success',
      videoUrl: result.video?.url || result.url || '',
      cover: result.video?.cover || result.cover || '',
      prompt: task.prompt,
    }];
  } catch (err) {
    task.status = STATUS.failed;
    task.error = err.message;
    saveDb();
  }
}

module.exports = {
  configured,
  modelList,
  streamChat,
  runImageTask,
  runVideoTask,
  STATUS,
  config: {
    BASE_URL,
    CHAT_MODEL,
    IMAGE_MODEL,
    VIDEO_MODEL,
    hasKey: configured(),
  },
};
