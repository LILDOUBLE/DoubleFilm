#!/usr/bin/env python3
"""Generate src/zh-dict.ts from zh_dict.json."""
import json

d = json.load(open("zh_dict.json", encoding="utf-8"))
lines = ["/* 自动生成：scripts/gen_dict_ts.py —— 请勿手改，改词典后重新生成 */",
         "export const ZH_DICT: Record<string, string> = {"]
for k in sorted(d):
    v = d[k]
    if v == k:
        continue  # skip untranslated fallbacks
    lines.append("  " + json.dumps(k, ensure_ascii=False) + ": " + json.dumps(v, ensure_ascii=False) + ",")
lines.append("};")
lines.append("")
open("src/zh-dict.ts", "w", encoding="utf-8").write("\n".join(lines))
print("entries:", len(lines) - 3)
