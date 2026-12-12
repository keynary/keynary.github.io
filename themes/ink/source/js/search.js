(() => {
  const dialog = document.querySelector('dialog.search');
  const toggle = document.querySelector('.search-toggle');
  if (!dialog?.showModal || !toggle) return;

  const input = dialog.querySelector('input');
  const status = dialog.querySelector('.search-status');
  const list = dialog.querySelector('.results');
  const shuffle = document.querySelector('.shuffle');
  let request;
  let posts;

  // Nothing to download until the first search or random read.
  function loadPosts() {
    if (!request) {
      request = fetch(dialog.dataset.index).then(response => {
        if (!response.ok) throw new Error('Search unavailable');
        return response.json();
      }).then(data => {
        if (!Array.isArray(data) || !data.length) throw new Error('No posts');
        posts = data;
        return posts;
      }).catch(error => {
        request = null;
        throw error;
      });
    }
    return request;
  }

  function highlight(node, text, matcher) {
    if (!matcher) {
      node.textContent = text;
      return;
    }
    let offset = 0;
    for (const match of text.matchAll(matcher)) {
      const mark = document.createElement('mark');
      mark.textContent = match[0];
      node.append(text.slice(offset, match.index), mark);
      offset = match.index + match[0].length;
    }
    node.append(text.slice(offset));
  }

  function render() {
    if (!posts) return;
    const query = input.value.trim().toLowerCase();
    const terms = [...new Set(query.split(/\s+/).filter(Boolean))];
    const matcher = terms.length
      ? new RegExp(terms.map(term => term.replace(/[.*+?^$()|[\]\\]/g, '\\$&')).join('|'), 'gi')
      : null;
    const matches = [];
    for (const post of posts) {
      const title = post.title.toLowerCase();
      const body = post.text.toLowerCase();
      if (!terms.every(term => title.includes(term) || body.includes(term) || post.date.includes(term))) continue;
      const score = title === query ? Infinity : terms.filter(term => title.includes(term)).length;
      matches.push({ post, score });
    }
    matches.sort((a, b) => b.score - a.score);
    status.textContent = !query ? '最近文章' : matches.length
      ? '找到 ' + matches.length + ' 篇文章'
      : '没有找到相关文章，试试更短的关键词。';
    const fragment = document.createDocumentFragment();
    for (const { post } of (query ? matches : matches.slice(0, 6))) {
      const item = document.createElement('li');
      const link = document.createElement('a');
      const title = document.createElement('strong');
      const time = document.createElement('time');
      link.href = post.path;
      time.dateTime = post.date.replaceAll('.', '-');
      highlight(time, post.date, matcher);
      highlight(title, post.title, matcher);
      link.append(time, title);
      if (query) {
        const index = post.text.search(matcher);
        const start = Math.max(0, index - 20);
        const snippet = (start ? '…' : '') + post.text.slice(start, start + 76) +
          (post.text.length > start + 76 ? '…' : '');
        const p = document.createElement('p');
        highlight(p, snippet, matcher);
        link.append(p);
      }
      item.append(link);
      fragment.append(item);
    }
    list.replaceChildren(fragment);
    list.scrollTop = 0;
  }

  async function openSearch() {
    if (dialog.open) return;
    // Keyboard shortcuts may start without a focused element. Give the
    // dialog a visible control to return focus to when it closes.
    if (document.activeElement === document.body) toggle.focus({ preventScroll: true });
    dialog.showModal();
    input.select();
    status.textContent = '正在加载文章…';
    try {
      await loadPosts();
      render();
    } catch {
      status.textContent = '文章加载失败，请稍后重试，或直接浏览归档。';
    }
  }

  toggle.hidden = false;
  if (!/Mac|iPad|iPhone/.test(navigator.platform)) toggle.querySelector('kbd').textContent = 'Ctrl K';
  toggle.addEventListener('click', openSearch);
  dialog.querySelector('.close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  input.addEventListener('input', event => { if (!event.isComposing) render(); });
  input.addEventListener('compositionend', render);
  document.addEventListener('keydown', event => {
    if (event.isComposing || event.defaultPrevented || event.altKey) return;
    const editing = event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
    if (((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') ||
        (!editing && !event.ctrlKey && !event.metaKey && event.key === '/')) {
      event.preventDefault();
      if (dialog.open) input.select();
      else openSearch();
      return;
    }
    if (!dialog.open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      dialog.close();
      return;
    }
    const links = [...list.querySelectorAll('a')];
    const current = links.indexOf(document.activeElement);
    if (event.key === 'Enter' && event.target === input && links.length) {
      event.preventDefault();
      links[0].click();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = current + (event.key === 'ArrowDown' ? 1 : -1);
      (links[next] || input).focus();
    }
  });

  if (shuffle) {
    shuffle.hidden = false;
    shuffle.addEventListener('click', async () => {
      shuffle.disabled = true;
      try {
        const articles = await loadPosts();
        location.assign(articles[Math.floor(Math.random() * articles.length)].path);
      } catch {
        location.assign(dialog.querySelector('footer a').href);
      } finally {
        shuffle.disabled = false;
      }
    });
  }
})();
