#!/usr/bin/env python3
"""Round 2: broaden UI string extraction (any-case JSX text, dashes, ellipsis)."""
import re, os, json, collections

pat_jsx = re.compile(r">\s*([A-Za-z][^\n<>{}]{1,70}?)\s*<")
pat_attr = re.compile(r"(?:placeholder|title|aria-label|tooltip)=\"([^\"]{2,70})\"")
pat_label = re.compile(r"label=\"([^\"]{2,60})\"")
# plain-string UI contexts: {'Text'} style ternaries inside className blocks etc are noisy; skip.

ok_word = re.compile(r"^[A-Za-z][A-Za-z0-9 ,'&;.:\-–—/!?…@()%+]*$")

existing = json.load(open("zh_dict.json", encoding="utf-8"))
cnt = collections.Counter()
for root, dirs, files in os.walk("src"):
    for f in files:
        if not f.endswith(".tsx"):
            continue
        t = open(os.path.join(root, f), encoding="utf-8").read()
        for pat in (pat_jsx, pat_attr, pat_label):
            for m in pat.findall(t):
                s = m.strip()
                if not s or len(s) > 70 or not ok_word.match(s):
                    continue
                # must contain a space OR be a common capitalized word (avoid code identifiers)
                if " " not in s and not re.match(r"^[A-Z][a-z]+", s):
                    continue
                if re.search(r"(className|onClick|useState|=>|props|==|\bdiv\b|\bvar\b)", s):
                    continue
                cnt[s] += 1

new = [s for s in cnt if s not in existing and cnt[s] >= 1]
print("distinct total:", len(cnt), "| new missing:", len(new))
data = json.load(open("ui_strings.json", encoding="utf-8"))
have = {x[0] for x in data}
for s in new:
    data.append([s, cnt[s], "round2"])
json.dump(data, open("ui_strings.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(new[:60])
