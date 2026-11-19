#!/usr/bin/env python3
"""Extract UI-facing English strings from src/**/*.tsx for translation."""
import re, os, collections, json

pat_jsx = re.compile(r">\s*([A-Z][A-Za-z0-9 &'’.,\-!?/:]{1,44}?)\s*<")
pat_attr = re.compile(r"(?:placeholder|title|aria-label)=\"([^\"]{2,64})\"")
pat_label = re.compile(r"label=\"([^\"]{2,48})\"")

cnt = collections.Counter()
where = {}
for root, dirs, files in os.walk("src"):
    dirs[:] = [d for d in dirs if d not in ("node_modules",)]
    for f in files:
        if not f.endswith(".tsx"):
            continue
        p = os.path.join(root, f)
        t = open(p, encoding="utf-8").read()
        for pat in (pat_jsx, pat_attr, pat_label):
            for m in pat.findall(t):
                s = m.strip()
                if not s or s.isupper() and len(s) > 12:
                    continue
                cnt[s] += 1
                where.setdefault(s, p)

out = [[s, c, where[s]] for s, c in cnt.most_common()]
json.dump(out, open("ui_strings.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("distinct:", len(cnt), " total hits:", sum(cnt.values()))
for s, c in cnt.most_common(40):
    print(c, "|", s)
