/**
 * DoubleFilm 本地 LLM 配置（仿 Hermes profile 风格）
 *
 * 读取 userData/llm.config.json：
 *   {
 *     "base_url": "http://192.168.3.91:8080/v1",
 *     "model": "qwen3.8-flash-next-iq3_s-abliterated",
 *     "api_key_env": "HERMES_CUSTOM_QWEN_API_KEY",   // 可选：从环境变量取密钥
 *     "api_key": "***",                             // 可选：直接写密钥（环境变量优先）
 *     "env_file": "F:/HermesData/.env",              // 可选：额外加载的 .env 文件
 *     "timeout_ms": 240000
 *   }
 * 文件不存在时用下面的默认值（huihui 本地端点）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';

export interface LocalLlmConfig {
  base_url: string;
  model: string;
  api_key?: string;
  api_key_env?: string;
  env_file?: string;
  timeout_ms: number;
}

const DEFAULTS: LocalLlmConfig = {
  base_url: 'http://192.168.3.91:8080/v1',
  model: 'qwen3.8-flash-next-iq3_s-abliterated',
  api_key_env: 'HERMES_CUSTOM_QWEN_API_KEY',
  env_file: 'F:/HermesData/.env',
  timeout_ms: 240_000,
};

export function llmConfigPath(): string {
  return path.join(app.getPath('userData'), 'llm.config.json');
}

let cached: LocalLlmConfig | null = null;

function loadEnvFile(filePath: string): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    for (const line of fs.readFileSync(filePath, 'utf-8').split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const eq = t.indexOf('=');
      if (eq > 0) out[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
    }
  } catch { /* env file missing is fine */ }
  return out;
}

export function getLocalLlmConfig(): LocalLlmConfig {
  if (cached) return cached;
  let merged: LocalLlmConfig = { ...DEFAULTS };
  try {
    const raw = JSON.parse(fs.readFileSync(llmConfigPath(), 'utf-8')) as Partial<LocalLlmConfig>;
    merged = { ...merged, ...raw };
  } catch { /* first run: use defaults */ }

  const envFileVars = merged.env_file ? loadEnvFile(merged.env_file) : {};
  const resolveKey = (name?: string): string | undefined => {
    if (!name) return undefined;
    return process.env[name]?.trim() || envFileVars[name]?.trim() || undefined;
  };
  const apiKey = resolveKey(merged.api_key_env) || merged.api_key?.trim() || '';

  cached = { ...merged, api_key: apiKey };
  console.log(`[llm-config] base=${cached.base_url} model=${cached.model} key=${apiKey ? 'set' : 'MISSING'}`);
  return cached;
}

/** 开发/测试用：清掉缓存让配置改动生效 */
export function resetLocalLlmConfigCache(): void { cached = null; }
