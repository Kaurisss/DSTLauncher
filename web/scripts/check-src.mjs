// 源码结构自检。
//
// 这里查两类 Vite 构建**不会报错**、但运行时会出问题的事情：
//
//   1. @/ 导入指向不存在的文件
//      ESLint 不做模块解析，写错层级只有 vite build 才会炸（本项目犯过三次）。
//
//   2. 视图组件出现多个根节点
//      App.vue 用 <Transition> 包裹视图，而 Transition 只接受「恰好一个」根元素。
//      多根（fragment）不会报错，但会让切换动画失效——表现为来回点导航后右侧内容空白。
//
// 用法：pnpm run lint（先跑本脚本，再跑 eslint）

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src');

const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(vue|js)$/.test(e.name)) files.push(p);
  }
})(src);

const rel = p => path.relative(root, p).replace(/\\/g, '/');
const problems = [];

/* ---------- 1. @/ 导入是否可解析 ---------- */

/** 支持省略扩展名的解析：@/x/y 可能是 y.js / y.vue / y/index.js */
function resolvable(spec) {
  const base = path.join(src, spec.replace(/^@\//, ''));
  const candidates = [
    base,
    base + '.js',
    base + '.vue',
    base + '.json',
    path.join(base, 'index.js'),
    path.join(base, 'index.vue'),
  ];
  return candidates.some(p => {
    try {
      return fs.statSync(p).isFile();
    } catch (_) {
      return false;
    }
  });
}

for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  for (const m of text.matchAll(/(?:\bfrom\s+|import\s+)'(@\/[^']*)'/g)) {
    if (!resolvable(m[1])) {
      problems.push(`${rel(file)}  ->  @/ 导入找不到文件：${m[1]}`);
    }
  }
}

/* ---------- 2. 视图组件是否单一根节点 ---------- */

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img',
  'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

/** 找出模板里的顶层元素名 */
function topLevelTags(template) {
  const cleaned = template.replace(/<!--[\s\S]*?-->/g, '');

  // 属性部分显式允许引号包裹的任意内容，这样 attr 里的 ">" / ">=" 不会把标签截断
  const TAG = /<(\/?)([A-Za-z][\w.-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/g;

  const tags = [];
  let depth = 0;

  for (const m of cleaned.matchAll(TAG)) {
    const closing = m[1] === '/';
    const name = m[2];
    const attrs = m[3] || '';
    // 自闭合标签不会改变层级。注意 `/` 可能被属性正则吞掉，要单独判断结尾
    const selfClosing = /\/\s*$/.test(attrs) || VOID_TAGS.has(name.toLowerCase());

    if (closing) {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth === 0) tags.push(name);
    if (!selfClosing) depth++;
  }
  return tags;
}

for (const file of files) {
  if (!file.endsWith('.vue') || !/[\\/]views[\\/]/.test(file)) continue;

  const text = fs.readFileSync(file, 'utf8');
  const m = /<template>([\s\S]*)<\/template>/.exec(text);
  if (!m) {
    problems.push(`${rel(file)}  ->  没有 <template> 块`);
    continue;
  }
  const roots = topLevelTags(m[1]);
  if (roots.length !== 1) {
    problems.push(
      `${rel(file)}  ->  视图必须有且只有一个根节点，实际 ${roots.length} 个：${roots.join(', ')}`,
    );
  }
}

const TOKEN_CHECK_EXCLUDED = new Set([
  'src/styles/tokens.css',
  'src/lib/mapTerrain.js',
  'src/lib/mapLandmarks.js',
  'src/components/rooms/SavedMapViewport.vue',
]);

const CUSTOM_UI_FILES = new Set([
  'src/components/ui/Icon.vue',
  'src/components/ui/IconAction.vue',
  'src/components/ui/UiCard.vue',
  'src/components/ui/UiProgress.vue',
  'src/components/ui/UiToolbar.vue',
  'src/components/ui/UiFloatingSearch.vue',
  'src/components/ui/UiOutline.vue',
]);

const PALETTE_CLASS_RE = /\b(?:bg|text|border|ring|outline|fill|stroke)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|[1-9]00|950)(?:\/\d+)?\b/g;
const ARBITRARY_FONT_SIZE_RE = /\btext-\[\d+(?:\.\d+)?(?:px|rem)\]/g;
const ARBITRARY_RADIUS_RE = /\brounded-\[\d+(?:\.\d+)?px\]/g;
const NON_4PX_TW_SPACING_RE = /(?:^|[\s"'`:])(-?(?:p|px|py|pt|pr|pb|pl|ps|pe|m|mx|my|mt|mr|mb|ml|ms|me|gap|gap-x|gap-y|space-x|space-y)-(?:\d+\.5|\[\d+(?:\.\d+)?px\]))(?=[\s"'`]|$)/g;
const CSS_SPACING_DECL_RE = /\b(?:padding|margin)(?:-(?:top|right|bottom|left|inline|block|inline-start|inline-end|block-start|block-end))?\s*:\s*([^;]+);|\b(?:row-|column-)?gap\s*:\s*([^;]+);/g;
const RAW_CSS_COLOR_RE = /#[0-9a-fA-F]{3,8}\b|oklch\(/g;

function shouldCheckDesignTokens(relPath) {
  if (TOKEN_CHECK_EXCLUDED.has(relPath)) return false;
  if (relPath.startsWith('src/components/ui/') && !CUSTOM_UI_FILES.has(relPath)) return false;
  return true;
}

const cssFiles = [];
for (const name of fs.readdirSync(path.join(src, 'styles'))) {
  if (name.endsWith('.css')) cssFiles.push(path.join(src, 'styles', name));
}

for (const file of [...files, ...cssFiles]) {
  const relPath = rel(file);
  if (!shouldCheckDesignTokens(relPath)) continue;
  const text = fs.readFileSync(file, 'utf8');

  if (relPath.endsWith('.css')) {
    const stripped = text.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of stripped.matchAll(RAW_CSS_COLOR_RE)) {
      problems.push(`${relPath}  ->  禁止在 tokens.css 外硬编码颜色值：${m[0]}`);
    }
    if (relPath === 'src/styles/legacy.css' && /--(?:radius|shadow)(?:-[a-z0-9-]+)?\s*:/.test(stripped)) {
      problems.push(`${relPath}  ->  禁止在 legacy.css 重复定义 --radius* / --shadow* 变量`);
    }
    for (const m of stripped.matchAll(CSS_SPACING_DECL_RE)) {
      const val = (m[1] || m[2] || '').trim();
      for (const part of val.split(/\s+/)) {
        if (/^-?\d*\.?\d+px$/.test(part)) {
          const px = parseFloat(part);
          if (px !== 0 && Math.abs(px) % 4 !== 0) {
            problems.push(`${relPath}  ->  间距值必须是 4 的倍数或使用 --space-* Token：${part}`);
          }
        }
      }
    }
    continue;
  }

  for (const m of text.matchAll(PALETTE_CLASS_RE)) {
    problems.push(`${relPath}  ->  禁止使用原始 Tailwind 调色板类，请改用语义 Token：${m[0]}`);
  }
  for (const m of text.matchAll(ARBITRARY_FONT_SIZE_RE)) {
    problems.push(`${relPath}  ->  禁止使用任意字号，请改用标准字号阶梯（text-2xs/xs/sm/base/lg）：${m[0]}`);
  }
  for (const m of text.matchAll(ARBITRARY_RADIUS_RE)) {
    problems.push(`${relPath}  ->  禁止使用任意圆角，请改用标准圆角阶梯（rounded-sm/md/lg/xl/full）：${m[0]}`);
  }
  const nonStyleText = text.replace(/<style[\s\S]*?<\/style>/g, '');
  for (const m of nonStyleText.matchAll(NON_4PX_TW_SPACING_RE)) {
    problems.push(`${relPath}  ->  禁止使用非 4px 倍数或像素任意值间距，请改用 4px 阶梯或语义间距（tight/related/group/panel/section/page）：${m[1]}`);
  }
  const styleBlock = text.match(/<style[^>]*>([\s\S]*?)<\/style>/);
  if (styleBlock) {
    const stripped = styleBlock[1].replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of stripped.matchAll(RAW_CSS_COLOR_RE)) {
      problems.push(`${relPath}  ->  <style> 中禁止硬编码颜色值，请改用 CSS 变量：${m[0]}`);
    }
  }
}

if (problems.length) {
  console.error('源码自检未通过：');
  problems.forEach(p => console.error('  [x] ' + p));
  process.exit(1);
}
console.log(`源码自检通过（${files.length} 个文件；@/ 导入可解析、视图均为单一根节点、设计 Token 规范通过）`);
