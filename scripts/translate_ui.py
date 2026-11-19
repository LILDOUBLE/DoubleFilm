#!/usr/bin/env python3
"""Batch-translate extracted UI strings to Chinese using mac-splish endpoint."""
import json, re, sys, urllib.request

API = "http://192.168.3.109:12345/v1/chat/completions"
KEY = "15598009"

def chat(messages, max_tokens=4000):
    body = json.dumps({
        "model": "ISTA-DASLab/Qwen3.8-Flash-Next-GSQ-RCO-GGUF:Q2_0",
        "messages": messages,
        "temperature": 0.1,
        "max_tokens": max_tokens,
        "chat_template_kwargs": {"enable_thinking": False},
    }).encode()
    req = urllib.request.Request(API, data=body, headers={
        "Content-Type": "application/json", "x-api-key": KEY})
    with urllib.request.urlopen(req, timeout=300) as r:
        d = json.load(r)
    return d["choices"][0]["message"]["content"]

def translate_batch(strings):
    numbered = "\n".join(f"{i+1}. {s}" for i, s in enumerate(strings))
    prompt = (
        "你是软件 UI 本地化专家。把下面每个英文界面字符串翻译成简体中文（视频剪辑软件语境，"
        "如 timeline=时间线, clip=片段, trim=修剪, render=渲染, prompt=提示词, element 保留英文术语时译为“元素”, "
        "生成类按钮用动词短语如“生成”）。要求：只输出 JSON 对象，键为原字符串，值为译文；不要解释；"
        "术语和占位符如 @Tag、MP4、AI、SAM 3、URL 等保持原样。\n\n" + numbered + "\n\n输出 JSON："
    )
    out = chat([{"role": "user", "content": prompt}])
    m = re.search(r"\{.*\}", out, re.S)
    if not m:
        raise ValueError("no json in reply: " + out[:200])
    return json.loads(m.group(0))

def main():
    data = json.load(open("ui_strings.json", encoding="utf-8"))
    cutoff = int(sys.argv[1]) if len(sys.argv) > 1 else 3
    strings = [s for s, c, w in data if c >= cutoff]
    try:
        result = json.load(open("zh_dict.json", encoding="utf-8"))
    except FileNotFoundError:
        result = {}
    todo = [s for s in strings if s not in result]
    print(f"{len(strings)} strings >= {cutoff} hits; {len(todo)} to translate", flush=True)
    B = 60
    for i in range(0, len(todo), B):
        batch = todo[i:i+B]
        for attempt in range(3):
            try:
                got = translate_batch(batch)
                missing = [s for s in batch if s not in got]
                for s in missing:
                    got[s] = s  # keep English as fallback
                result.update(got)
                json.dump(result, open("zh_dict.json", "w", encoding="utf-8"), ensure_ascii=False, indent=0)
                print(f"batch {i//B+1}/{(len(todo)+B-1)//B} done ({len(result)} total)", flush=True)
                break
            except Exception as e:
                print(f"batch {i//B+1} attempt {attempt+1} failed: {e}", flush=True)
                if attempt == 2:
                    raise
main()
