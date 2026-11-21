/**
 * OpenAI 兼容端点调用（默认指向本地 huihui/strata）。
 * LLM 与视觉全部走这里，替代原来的 fal.ai openrouter / any-llm。
 */
import { getLocalLlmConfig } from '../llm-config.js';

/** 给渲染进程的只读配置（不暴露密钥） */
export function getLocalLlmInfo(): { model: string; base_url: string; has_key: boolean } {
  const cfg = getLocalLlmConfig();
  return { model: cfg.model, base_url: cfg.base_url, has_key: Boolean(cfg.api_key) };
}

type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: unknown };

export interface LocalChatRequest {
  messages: ChatMessage[];
  model?: string;
  maxTokens?: number;
  temperature?: number;
  jsonObject?: boolean;
  timeoutMs?: number;
}

export async function localChat(req: LocalChatRequest): Promise<string> {
  const cfg = getLocalLlmConfig();
  const body: Record<string, unknown> = {
    model: req.model?.trim() || cfg.model,
    messages: req.messages,
    max_tokens: req.maxTokens ?? 4096,
  };
  if (typeof req.temperature === 'number') body.temperature = req.temperature;
  if (req.jsonObject) body.response_format = { type: 'json_object' };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), req.timeoutMs ?? cfg.timeout_ms ?? 240_000);
  try {
    const response = await fetch(`${cfg.base_url.replace(/\/+$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(cfg.api_key ? { Authorization: `Bearer ${cfg.api_key}` } : {}),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(`本地模型 ${cfg.base_url} 返回 ${response.status}：${text.slice(0, 300)}`);
    }
    const data = await response.json() as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content?.trim() ?? '';
    if (!content) throw new Error('本地模型返回了空内容。');
    return content;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error(`本地模型响应超时（${Math.round((req.timeoutMs ?? cfg.timeout_ms ?? 240_000) / 1000)} 秒）。`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

/** 本地模型支持 image_url（data: URL 即可），不再需要 fal 上传。 */
export function textUserMessage(text: string): ChatMessage {
  return { role: 'user', content: text };
}

export function visionUserMessage(text: string, imageUrls: string[], maxImages = 6): ChatMessage {
  const images = imageUrls.filter(Boolean).slice(0, maxImages);
  if (images.length === 0) return textUserMessage(text);
  return {
    role: 'user',
    content: [
      { type: 'text', text },
      ...images.map((url) => ({ type: 'image_url', image_url: { url } })),
    ],
  };
}
