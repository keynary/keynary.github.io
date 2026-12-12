'use strict';

const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..');
const publicRoot = path.join(projectRoot, 'public');
const postsRoot = path.join(projectRoot, 'source', '_posts');
const problems = [];
// Pass the deployed Pages URL to catch builds for the wrong host or subdirectory.
const siteConfig = fs.readFileSync(path.join(projectRoot, '_config.yml'), 'utf8');
const configuredUrl = siteConfig.match(/^url:\s*['"]?([^\s'"]+)/m)?.[1];
const site = new URL(process.env.PAGES_URL || configuredUrl);
if (!site.pathname.endsWith('/')) site.pathname += '/';

function walk(directory, predicate = () => true) {
  if (!fs.existsSync(directory)) return [];

  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...walk(target, predicate));
    } else if (predicate(target)) {
      files.push(target);
    }
  }
  return files;
}

function validatePost(postPath) {
  const source = fs.readFileSync(postPath, 'utf8');
  const relativePath = path.relative(projectRoot, postPath);
  const frontmatter = source.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);

  if (!frontmatter) {
    problems.push(`${relativePath}: 缺少 YAML frontmatter`);
  } else if (!/^date:\s*\S+/m.test(frontmatter[1])) {
    problems.push(`${relativePath}: 缺少 date 属性`);
  }

  let fence = '';
  for (const [index, line] of source.split(/\r?\n/).entries()) {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      if (!fence) fence = fenceMatch[1][0];
      else if (fence === fenceMatch[1][0]) fence = '';
      continue;
    }
    if (fence) continue;

    const withoutInlineCode = line.replace(/`[^`]*`/g, '');
    if (withoutInlineCode.includes('![[')) {
      problems.push(`${relativePath}:${index + 1}: 存在无法由 Hexo 渲染的 Obsidian 图片嵌入`);
    }
  }
}

function localTargetExists(htmlPath, rawReference) {
  if (!rawReference || rawReference.startsWith('#')) return true;
  // Some older notes include editor deep links or pasted social sharing text.
  // This is a site-routing check, not a validator for external links.
  if (/^(?:[a-z]+:|\/\/)/i.test(rawReference) &&
      !rawReference.includes(site.host) && !rawReference.includes('stoic-yang.github.io')) return true;

  let url;
  try {
    const relativeHtml = path.relative(publicRoot, htmlPath).split(path.sep).join('/');
    url = new URL(rawReference, new URL(relativeHtml, site));
  } catch {
    return false;
  }

  if (url.hostname === 'stoic-yang.github.io') return false;
  if (url.origin !== site.origin) return true;
  if (url.pathname === site.pathname.slice(0, -1)) url.pathname += '/';
  if (!url.pathname.startsWith(site.pathname)) return false;
  let pathname = '/' + url.pathname.slice(site.pathname.length);
  try {
    pathname = decodeURIComponent(pathname);
  } catch {
    return false;
  }

  const candidate = path.resolve(publicRoot, `.${pathname}`);
  if (!candidate.startsWith(`${publicRoot}${path.sep}`) && candidate !== publicRoot) return false;

  const targets = [candidate];
  if (pathname.endsWith('/') || !path.extname(candidate)) {
    targets.push(path.join(candidate, 'index.html'));
  }
  return targets.some(target => fs.statSync(target, { throwIfNoEntry: false })?.isFile());
}

if (!fs.existsSync(publicRoot)) {
  problems.push('public/: 站点尚未生成，请先运行 npm run build');
}

const postFiles = walk(postsRoot, file => path.extname(file) === '.md' && path.dirname(file) === postsRoot);
for (const postPath of postFiles) validatePost(postPath);

const htmlFiles = walk(publicRoot, file => path.extname(file) === '.html');
const articles = new Set();
const attributePattern = /\b(?:href|src)=(?:"([^"]+)"|'([^']+)')/g;
for (const htmlPath of htmlFiles) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const relative = path.relative(publicRoot, htmlPath).split(path.sep).join('/');
  const legacy = 'stoic-yang.github.io/';
  const isRedirect = site.pathname === '/' && relative.startsWith(legacy);
  const destination = isRedirect ? relative.slice(legacy.length) : relative;
  const expected = new URL(destination.replace(/(^|\/)index\.html$/, '$1'), site);
  if (!isRedirect && /<article class="post(?: has-toc)?">/.test(html)) {
    articles.add(expected.pathname);
  }
  if (isRedirect && !html.includes('content="0;url=' + expected.pathname.replace(/&/g, '&amp;') + '"')) {
    problems.push(relative + ' 缺少指向原文的跳转');
  }
  if (site.pathname === '/' && !isRedirect && path.basename(relative) === 'index.html' &&
      !fs.existsSync(path.join(publicRoot, legacy, relative))) {
    problems.push(relative + ' 缺少旧项目路径的兼容入口');
  }
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  if (!canonical || decodeURI(canonical) !== decodeURI(expected.href)) {
    problems.push(relative + ' 的规范链接与发布地址不一致 ' + canonical);
  }
  const image = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
  if (image && !localTargetExists(htmlPath, image)) {
    problems.push(relative + ' 的分享图片地址无效 ' + image);
  }
  let match;
  while ((match = attributePattern.exec(html))) {
    const reference = match[1] || match[2];
    if (!localTargetExists(htmlPath, reference)) {
      problems.push(`${path.relative(projectRoot, htmlPath)}: 本地引用不存在 ${reference}`);
    }
  }
}

// Every search result must identify a different published article, including
// when the site is built under a project path instead of the domain root.
try {
  const index = JSON.parse(fs.readFileSync(path.join(publicRoot, 'search.json'), 'utf8'));
  if (!Array.isArray(index)) throw new Error('应为文章列表');
  for (const item of index) {
    if (!item.title || typeof item.text !== 'string' || !articles.delete(item.path)) {
      problems.push('搜索条目缺失、重复或未指向文章 ' + item.path);
    }
  }
  if (articles.size) problems.push('有 ' + articles.size + ' 篇文章未被索引');
} catch (error) {
  problems.push('无法读取搜索索引 ' + error.message);
}

const feedPath = path.join(publicRoot, 'atom.xml');
if (fs.existsSync(feedPath)) {
  const feed = fs.readFileSync(feedPath, 'utf8');
  for (const [, href] of feed.matchAll(/<link\b[^>]*\bhref="([^"]+)"/g)) {
    if (new URL(href).origin !== site.origin || !localTargetExists(feedPath, href)) {
      problems.push('订阅源中的站内地址无效 ' + href);
    }
  }
} else {
  problems.push('缺少 atom.xml 订阅源');
}

if (fs.existsSync(path.join(publicRoot, '1970'))) {
  problems.push('public/1970/: 存在缺少有效日期的文章');
}

if (problems.length > 0) {
  console.error(`站点校验失败，共 ${problems.length} 项：`);
  for (const problem of problems) console.error(`- ${problem}`);
  process.exitCode = 1;
} else {
  console.log(`站点校验通过：${postFiles.length} 篇文章，${htmlFiles.length} 个 HTML 页面，本地引用完整。`);
}
