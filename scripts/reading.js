'use strict';

const strip = hexo.extend.helper.get('strip_html');
const urlFor = hexo.extend.helper.get('url_for');
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' };
const escape = hexo.extend.helper.get('escape_html');
const words = new Intl.Segmenter('zh-CN', { granularity: 'word' });

// Let Chinese titles wrap between words on a narrow screen.
hexo.extend.helper.register('print_title', title => {
  const parts = [];
  for (const { segment } of words.segment(title || '无题')) {
    // Keep common technical suffixes with the preceding word.
    if (/^[器熵组]$/.test(segment) && /^\p{Script=Han}{1,5}$/u.test(parts.at(-1))) {
      parts[parts.length - 1] += segment;
    } else {
      parts.push(segment);
    }
  }
  return parts.map(part => /^\p{Script=Han}{2,7}$/u.test(part)
    ? '<span class="word">' + part + '</span>'
    : escape(part)).join('');
});

function plain(html) {
  return strip(html.replace(/<\/(?:p|li|h[1-6]|tr|pre|td|th)>|<br\s*\/?>/gi, ' '))
    .replace(/&(amp|lt|gt|quot|nbsp|#x[\da-f]+|#\d+);/gi, (ref, name) => {
      if (name[0] !== '#') return entities[name] || ref;
      const code = Number(name.slice(1).replace(/^x/i, '0x'));
      return code <= 0x10ffff ? String.fromCodePoint(code) : ref;
    })
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[!\w+\][+-]?\s*/g, '')
    .replace(/\s+/g, ' ').trim();
}

const length = post => plain(post.content || '').replace(/\s/g, '').length;
hexo.extend.helper.register('reading_length', length);
hexo.extend.helper.register('reading_time', post => Math.max(1, Math.round(length(post) / 400)));

hexo.extend.helper.register('teaser', post => {
  const html = (post.excerpt || post.content || '')
    .replace(/<(pre|table|h[1-6])\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/\$\$[\s\S]+?\$\$/g, ' ');
  const text = plain(html).replace(/https?:\/\/\S+/g, '').trim();
  if (text.length <= 62) return text;
  const sentence = text.slice(0, 62).match(/^.{18,}?[。！？]/);
  return sentence ? sentence[0] : text.slice(0, 60).replace(/[，、：；\s]+$/, '') + '…';
});

// Include only the rendered text and public metadata of published posts.
hexo.extend.generator.register('reading-index', locals => {
  const entries = locals.posts.sort('-date').toArray()
    .filter(post => post.published && !post.password)
    .map(post => ({
      title: post.title || '无题',
      path: urlFor.call(hexo, post.path),
      date: post.date.format('YYYY.MM.DD'),
      text: plain(post.content || '')
    }));
  return { path: 'search.json', data: JSON.stringify(entries) };
});
