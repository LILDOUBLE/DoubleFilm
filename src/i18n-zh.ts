/**
 * DoubleFilm 中文本地化注入层
 * 原理：项目没有 i18n 框架，UI 字符串硬编码在 147 个 tsx 组件里。
 * 这里用一个「英文 → 中文」词典 + MutationObserver，在 DOM 层做精确/最长前缀替换，
 * 覆盖按钮、菜单、提示文字等所有操作文案。React 重渲染后 observer 会自动补翻。
 * 词典 zh-dict.ts 由 scripts/translate_ui.py + scripts/gen_dict_ts.py 生成。
 */
import { ZH_DICT } from './zh-dict';

// 精确匹配表（节点整段文本 = 英文原文）
const exact = new Map<string, string>();
// 含动态后缀的条目（如 "Remove this generation?" 带变量）按长度降序做前缀匹配
const prefix: Array<[string, string]> = Object.entries(ZH_DICT)
  .filter(([k]) => k.length >= 12)
  .sort((a, b) => b[0].length - a[0].length);

for (const [k, v] of Object.entries(ZH_DICT)) exact.set(k, v);

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'NOSCRIPT', 'CANVAS']);
const ATTRS = ['title', 'aria-label', 'placeholder'] as const;

// 动态拼接文案的前缀规则（如 "Describe shot 3..."、"Search models"）
const RULES: Array<[RegExp, string]> = [
  [/^Describe shot (\d+)/, '描述镜头 $1'],
  [/^Describe /, '描述'],
  [/^Ask about /, '询问关于'],
  [/^Custom (.+?)(\.\.\.)?$/, '自定义 $1$2'],
  [/^Enter your (.+?) key/, '输入你的 $1 密钥'],
  [/^Enter (.+)/, '输入 $1'],
  [/^Search (.+)/, '搜索 $1'],
  [/^Find (.+)/, '查找 $1'],
  [/^Add (.+)/, '添加 $1'],
  [/^Choose (.+)/, '选择 $1'],
  [/^Select (.+)/, '选择 $1'],
  [/^Remove (.+)/, '移除 $1'],
  [/^Open (.+)/, '打开 $1'],
  [/^Close (.+)/, '关闭 $1'],
  [/^Save (.+)/, '保存 $1'],
  [/^No (.+) (yet|found)/, '暂无 $1'],
  [/^Project name/, '项目名称'],
  [/^e\.g\. /, '例如：'],
  [/^Type a message/, '输入消息'],
  [/^Answer or describe/, '回答或描述'],
];

function ruleTranslate(s: string): string | null {
  for (const [re, out] of RULES) {
    const m = s.match(re);
    if (m) return s.replace(re, out);
  }
  return null;
}

function translateText(node: Text): void {
  const parent = node.parentElement;
  if (!parent || SKIP_TAGS.has(parent.tagName)) return;
  const raw = node.data;
  if (!raw || !raw.trim() || raw.length > 200) return;
  const trimmed = raw.trim();
  const hit = exact.get(trimmed);
  if (hit) {
    node.data = raw.replace(trimmed, hit);
    return;
  }
  for (const [en, zh] of prefix) {
    if (trimmed === en) return; // exact 已处理
    if (trimmed.startsWith(en)) {
      node.data = raw.replace(en, zh);
      return;
    }
  }
  const ruled = ruleTranslate(trimmed);
  if (ruled && ruled !== trimmed) node.data = raw.replace(trimmed, ruled);
}

function translateAttrs(el: Element): void {
  for (const attr of ATTRS) {
    const v = el.getAttribute(attr);
    if (!v) continue;
    const hit = exact.get(v);
    if (hit) {
      el.setAttribute(attr, hit);
      continue;
    }
    const ruled = ruleTranslate(v);
    if (ruled && ruled !== v) el.setAttribute(attr, ruled);
  }
}

function walk(root: Node): void {
  if (root.nodeType === Node.TEXT_NODE) {
    translateText(root as Text);
    return;
  }
  if (root.nodeType === Node.ELEMENT_NODE) {
    translateAttrs(root as Element);
    for (const el of Array.from((root as Element).querySelectorAll('*'))) {
      translateAttrs(el);
    }
  }
  const it = document.createNodeIterator(root, NodeFilter.SHOW_TEXT);
  let n: Text | null;
  while ((n = it.nextNode() as Text | null)) translateText(n);
}

export function initChineseUI(): void {
  walk(document.body);
  const mo = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'attributes') {
        if (m.target.nodeType === Node.ELEMENT_NODE) translateAttrs(m.target as Element);
      } else if (m.type === 'characterData') {
        if (m.target.nodeType === Node.TEXT_NODE) translateText(m.target as Text);
      } else {
        for (const node of Array.from(m.addedNodes)) walk(node);
      }
    }
  });
  mo.observe(document.body, {
    childList: true, subtree: true, characterData: true,
    attributes: true, attributeFilter: [...ATTRS],
  });
  // 窗口标题
  const t = ZH_DICT['CineGen'] || ZH_DICT['CINEGEN'];
  if (t) document.title = t;
}
