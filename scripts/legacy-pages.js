'use strict';

// Links shared after the account rename used this project path on the new host.
// Emit only redirects for known pages. Do not rewrite missing URLs or assets.
hexo.extend.filter.register('after_generate', () => {
  const prefix = 'stoic-yang.github.io/';
  if (hexo.config.root !== '/') return;
  for (const file of hexo.route.list()) {
    if (file.startsWith(prefix) || !/(^|\/)index\.html$/.test(file)) continue;
    const target = new URL(file.slice(0, -'index.html'.length), hexo.config.url);
    const href = target.pathname.replace(/&/g, '&amp;');
    hexo.route.set(prefix + file, `<!doctype html>
<html lang="zh-CN"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="canonical" href="${target.origin}${href}">
<meta http-equiv="refresh" content="0;url=${href}">
<title>页面已迁移 · keynary</title>
</head><body>
<a href="${href}">前往新地址</a>
<script>location.replace(document.querySelector('a').href + location.search + location.hash)</script>
</body></html>
`);
  }
});
