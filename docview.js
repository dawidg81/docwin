/*! DocView 1.0.0 | drop-in Markdown documentation viewer | no build step, no framework */
(() => {
  'use strict';

  const VERSION = '1.0.0';
  const THIS_SCRIPT = document.currentScript;   // classic <script> only (needed to find docview.css)

  /* =====================================================================
   * Defaults (everything here can be overridden in docview.toml / .yaml)
   * ===================================================================== */
  const DEFAULTS = {
    docs: 'docs/',                 // folder with the Markdown files, relative to the page
    files: [],                     // explicit file list (relative to `docs`); skips manifest + scan
    manifest: 'manifest.json',     // JSON array of paths, relative to `docs`; false = don't use
    scan: true,                    // allow parsing the server's directory listing
    scan_depth: 6,
    extensions: ['md', 'markdown'],
    default: '',                   // document opened first ('' = README / index / first file)
    hash: 'docs',                  // URL looks like page.html#docs/dir/file.md
    root_title: 'Contents',        // title of the top-level folder listing
    prettify: true,                // "01-my_file.md" -> "My file"
    toc: true,                     // table of contents under the selected file
    toc_depth: 4,                  // deepest heading level in the TOC (1-6)
    highlight: true,               // syntax highlighting (highlight.js)
    sanitize: false,               // run rendered HTML through DOMPurify
    window: {
      height: '540px',
      min_height: '260px',
      max_width: '980px',
      resizable: true,
    },
    theme: {
      primary: 'navy',
      accent: 'cyan',
      sidebar: '#ffd9e6',
      paper: '#fffafc',
      ink: '#1a1a2e',
      font_sans: 'Verdana, Geneva, sans-serif',
      font_mono: '"Ubuntu Mono", ui-monospace, Consolas, monospace',
      fonts_css: 'https://fonts.googleapis.com/css2?family=Ubuntu+Mono:ital,wght@0,400;0,700;1,400;1,700&display=swap',
    },
    libs: {
      marked: 'https://cdnjs.cloudflare.com/ajax/libs/marked/12.0.2/marked.min.js',
      highlight: 'https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js',
      dompurify: 'https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.0.9/purify.min.js',
    },
  };

  /* =====================================================================
   * Tiny TOML / YAML subset parsers (no dependencies)
   * Supported: comments, strings, numbers, booleans, null, inline arrays,
   * one or more levels of sections/maps, YAML block lists.
   * ===================================================================== */
  const QUOTE_OPENERS = /[\s\[,=:{]/;

  function stripComment(line) {
    let q = null;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (q) {
        if (c === '\\' && q === '"') i++;
        else if (c === q) q = null;
      } else if ((c === '"' || c === "'") && (i === 0 || QUOTE_OPENERS.test(line[i - 1]))) {
        q = c;
      } else if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
        return line.slice(0, i);
      }
    }
    return line;
  }

  function splitTop(s) {            // split on commas outside quotes / nested brackets
    const out = [];
    let cur = '', q = null, depth = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) {
        cur += c;
        if (c === '\\' && q === '"') cur += s[++i] ?? '';
        else if (c === q) q = null;
        continue;
      }
      if (c === '"' || c === "'") { q = c; cur += c; continue; }
      if (c === '[') depth++;
      if (c === ']') depth--;
      if (c === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
      cur += c;
    }
    out.push(cur);
    return out.filter(x => x.trim() !== '');
  }

  function balanced(s) {
    let q = null, d = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '\\' && q === '"') i++; else if (c === q) q = null; }
      else if (c === '"' || c === "'") q = c;
      else if (c === '[') d++;
      else if (c === ']') d--;
    }
    return d <= 0;
  }

  function parseScalar(raw) {
    const s = raw.trim();
    let m;
    if (s === '') return '';
    if ((m = s.match(/^"([\s\S]*)"$/))) {
      return m[1].replace(/\\(["\\ntr])/g, (_, c) => ({ n: '\n', t: '\t', r: '\r' }[c] ?? c));
    }
    if ((m = s.match(/^'([\s\S]*)'$/))) return m[1];
    if (s[0] === '[' && s.endsWith(']')) {
      const inner = s.slice(1, -1).trim();
      return inner ? splitTop(inner).map(parseScalar) : [];
    }
    if (/^(true|false)$/i.test(s)) return s.toLowerCase() === 'true';
    if (/^(null|~)$/i.test(s)) return null;
    if (/^[+-]?\d+(\.\d+)?$/.test(s)) return Number(s);
    return s;
  }

  function parseTOML(text) {
    const root = {};
    let cur = root;
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = stripComment(lines[i]).trim();
      if (!line) continue;
      let m;
      if ((m = line.match(/^\[\s*([^\[\]]+?)\s*\]$/))) {          // [section] or [a.b]
        cur = root;
        for (const part of m[1].split('.')) cur = (cur[part.trim()] ??= {});
        continue;
      }
      const eq = line.indexOf('=');
      if (eq < 1) continue;
      const key = line.slice(0, eq).trim().replace(/^["']|["']$/g, '');
      let val = line.slice(eq + 1).trim();
      while (val.startsWith('[') && !balanced(val) && i + 1 < lines.length) {   // multi-line array
        val += ' ' + stripComment(lines[++i]).trim();
      }
      cur[key] = parseScalar(val);
    }
    return root;
  }

  function parseYAML(text) {
    const lines = [];
    for (const raw of text.split(/\r?\n/)) {
      const t = stripComment(raw).replace(/\s+$/, '');
      if (!t.trim() || t.trim() === '---') continue;
      lines.push({ indent: t.match(/^ */)[0].length, text: t.trim() });
    }
    let i = 0;
    const isItem = l => l.text === '-' || l.text.startsWith('- ');

    const list = indent => {
      const out = [];
      while (i < lines.length && lines[i].indent === indent && isItem(lines[i])) {
        out.push(parseScalar(lines[i].text.slice(1).trim()));
        i++;
      }
      return out;
    };
    const map = indent => {
      const out = {};
      while (i < lines.length && lines[i].indent === indent && !isItem(lines[i])) {
        const { text } = lines[i++];
        const m = text.match(/^("[^"]*"|'[^']*'|[^:]+?)\s*:(?:\s+(.*))?$/);
        if (!m) continue;
        const key = m[1].replace(/^["']|["']$/g, '');
        const rest = m[2] === undefined ? '' : m[2].trim();
        if (rest !== '') { out[key] = parseScalar(rest); continue; }
        const next = lines[i];
        out[key] = next && (next.indent > indent || (next.indent === indent && isItem(next)))
          ? block(next.indent) : null;
      }
      return out;
    };
    const block = indent => (i >= lines.length ? null : isItem(lines[i]) ? list(indent) : map(indent));

    return lines.length ? block(lines[0].indent) ?? {} : {};
  }

  function parseConfig(text, format) {
    if (!format) format = /^\s*[\w"'-]+\s*=/m.test(text) || /^\s*\[[^\]]+\]\s*$/m.test(text) ? 'toml' : 'yaml';
    return format === 'toml' ? parseTOML(text) : parseYAML(text);
  }

  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  function deepMerge(...srcs) {
    const out = {};
    for (const s of srcs) {
      if (!isObj(s)) continue;
      for (const [k, v] of Object.entries(s)) {
        out[k] = isObj(v) ? deepMerge(isObj(out[k]) ? out[k] : {}, v) : Array.isArray(v) ? [...v] : v;
      }
    }
    return out;
  }

  function normalize(c) {
    c.docs = String(c.docs || 'docs/');
    if (!c.docs.endsWith('/')) c.docs += '/';
    c.manifest = c.manifest ? String(c.manifest) : '';
    c.files = (Array.isArray(c.files) ? c.files : []).map(f => String(f).replace(/^\.?\//, ''));
    c.extensions = (Array.isArray(c.extensions) ? c.extensions : [c.extensions])
      .map(e => String(e ?? '').replace(/^\./, '')).filter(Boolean);
    if (!c.extensions.length) c.extensions = ['md', 'markdown'];
    c.scan = c.scan !== false;
    c.scan_depth = Math.max(0, Number(c.scan_depth) || 0);
    c.toc = c.toc !== false;
    c.toc_depth = Math.min(6, Math.max(1, Number(c.toc_depth) || 4));
    c.prettify = c.prettify !== false;
    c.highlight = c.highlight !== false;
    c.sanitize = c.sanitize === true;
    c.hash = String(c.hash || 'docs').replace(/[#/]/g, '');
    c.default = String(c.default || '').replace(/^\.?\//, '');
    c.root_title = String(c.root_title || 'Contents');
    return c;
  }

  /* =====================================================================
   * Loading helpers
   * ===================================================================== */
  const once = new Map();
  function loadScript(url) {
    if (!once.has(url)) {
      once.set(url, new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = url;
        s.onload = () => resolve();
        s.onerror = () => reject(new Error('Failed to load ' + url));
        document.head.append(s);
      }));
    }
    return once.get(url);
  }

  function loadStylesheet(url) {
    if (!once.has(url)) {
      once.set(url, new Promise(resolve => {
        const l = document.createElement('link');
        l.rel = 'stylesheet';
        l.href = url;
        l.onload = l.onerror = () => resolve();
        document.head.append(l);
      }));
    }
    return once.get(url);
  }

  // docview.css is fetched automatically from the folder docview.js lives in
  // (disable with data-css="none" on the script tag, or point it elsewhere with data-css="path/to.css")
  function ensureStyles() {
    const attr = THIS_SCRIPT && THIS_SCRIPT.dataset.css;
    if (attr === 'none') return Promise.resolve();
    if (document.querySelector('link[rel="stylesheet"][href*="docview"]')) return Promise.resolve();
    if (attr) return loadStylesheet(new URL(attr, document.baseURI).href);
    if (THIS_SCRIPT && THIS_SCRIPT.src) return loadStylesheet(new URL('docview.css', THIS_SCRIPT.src).href);
    return Promise.resolve();
  }

  async function loadConfig(el) {
    const explicit = el.dataset.config;
    const candidates = explicit ? [explicit] : ['docview.toml', 'docview.yaml', 'docview.yml'];
    for (const name of candidates) {
      let r;
      try { r = await fetch(new URL(name, document.baseURI), { cache: 'no-cache' }); } catch { r = null; }
      if (!r || !r.ok) continue;
      const text = await r.text();
      const format = /\.toml$/i.test(name) ? 'toml' : /\.ya?ml$/i.test(name) ? 'yaml' : undefined;
      try { return parseConfig(text, format); }
      catch (e) { throw new Error('Could not parse ' + name + ': ' + e.message); }
    }
    if (explicit) throw new Error('Config file "' + explicit + '" was not found.');
    return {};
  }

  /* =====================================================================
   * Small utilities
   * ===================================================================== */
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const enc = p => p.split('/').map(encodeURIComponent).join('/');
  const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  const slug = s => s.toLowerCase().trim().replace(/[^\w\s-]/g, '').replace(/\s+/g, '-');

  function makeIds(texts) {         // unique, stable heading ids
    const seen = {};
    return texts.map(t => {
      const base = slug(t) || 'section';
      const n = seen[base] = (seen[base] ?? -1) + 1;
      return n ? base + '-' + n : base;
    });
  }

  /* =====================================================================
   * The viewer
   * ===================================================================== */
  async function mountOne(el, overrides) {
    el.classList.add('dv');
    el.innerHTML =
      '<div class="dv-bar"><span class="dv-title">Loading\u2026</span></div>' +
      '<div class="dv-body"><nav class="dv-tree" aria-label="Documentation files"></nav>' +
      '<main class="dv-view" tabindex="0"><p class="dv-msg">Loading\u2026</p></main></div>';
    const treeEl  = el.querySelector('.dv-tree');
    const viewEl  = el.querySelector('.dv-view');
    const titleEl = el.querySelector('.dv-title');
    const message = html => { viewEl.innerHTML = '<p class="dv-msg">' + html + '</p>'; };

    /* ---- configuration ---- */
    let cfg;
    try {
      await ensureStyles();
      cfg = normalize(deepMerge(DEFAULTS, await loadConfig(el), overrides || {}));
    } catch (e) { message('<b>DocView:</b> ' + esc(e.message)); return null; }

    const set = (k, v) => { if (v != null && v !== '') el.style.setProperty(k, String(v)); };
    set('--dv-primary', cfg.theme.primary);   set('--dv-accent', cfg.theme.accent);
    set('--dv-sidebar', cfg.theme.sidebar);   set('--dv-paper', cfg.theme.paper);
    set('--dv-ink', cfg.theme.ink);           set('--dv-sans', cfg.theme.font_sans);
    set('--dv-mono', cfg.theme.font_mono);    set('--dv-height', cfg.window.height);
    set('--dv-min-height', cfg.window.min_height); set('--dv-max-width', cfg.window.max_width);
    el.classList.toggle('dv-resizable', cfg.window.resizable !== false);
    if (cfg.theme.fonts_css) loadStylesheet(cfg.theme.fonts_css);

    /* ---- libraries ---- */
    try {
      if (!window.marked) await loadScript(cfg.libs.marked);
      if (cfg.sanitize && !window.DOMPurify) await loadScript(cfg.libs.dompurify);
    } catch (e) { message('<b>DocView:</b> ' + esc(e.message)); return null; }
    if (cfg.sanitize && !window.DOMPurify) { message('<b>DocView:</b> DOMPurify is required by <code>sanitize</code> but is not available.'); return null; }
    // highlight.js is optional and never blocks rendering: it is applied whenever it arrives
    if (cfg.highlight && !window.hljs) {
      loadScript(cfg.libs.highlight).then(() => highlightAll()).catch(e => console.warn('[DocView]', e.message));
    }

    /* ---- derived values ---- */
    const extRe = new RegExp('\\.(' + cfg.extensions.map(e => e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')$', 'i');
    const isDoc = p => extRe.test(p);
    const docsBase = new URL(cfg.docs, document.baseURI);
    const HASH = '#' + cfg.hash + '/';
    const docUrl = p => new URL(enc(p), docsBase).href;
    const fileHash = p => HASH + enc(p);
    const dirHash  = p => HASH + (p ? enc(p) + '/' : '');

    // "01-getting_started.md" -> "Getting started"
    const pretty = name => {
      let s = name.replace(extRe, '');
      if (cfg.prettify) {
        s = s.replace(/^\d+[-_. ]+/, '').replace(/[-_]+/g, ' ').trim();
        if (s) s = s[0].toUpperCase() + s.slice(1);
      }
      return s || name;
    };

    /* ---- finding the files ---- */
    async function fromManifest() {
      const r = await fetch(new URL(cfg.manifest, docsBase), { cache: 'no-cache' });
      if (!r.ok) throw new Error('manifest: HTTP ' + r.status);
      const list = await r.json();
      if (!Array.isArray(list)) throw new Error('manifest is not a JSON array');
      return list.map(p => String(p).replace(/^\.?\//, '')).filter(isDoc);
    }

    async function fromListing(dir = '', depth = 0) {
      if (depth > cfg.scan_depth) return [];
      const r = await fetch(new URL(dir ? enc(dir.replace(/\/$/, '')) + '/' : '', docsBase));
      if (!r.ok) throw new Error('listing: HTTP ' + r.status);
      const page = new DOMParser().parseFromString(await r.text(), 'text/html');
      const found = [];
      for (const a of page.querySelectorAll('a[href]')) {
        const href = a.getAttribute('href');
        if (!href || /^([?#/.]|[a-z][a-z0-9+.-]*:)/i.test(href)) continue;   // parent, absolute, external
        let name;
        try { name = decodeURIComponent(href); } catch { continue; }
        if (name.endsWith('/')) found.push(...await fromListing(dir + name, depth + 1));
        else if (isDoc(name)) found.push(dir + name);
      }
      return found;
    }

    async function discover() {
      if (cfg.files.length) return cfg.files.filter(isDoc);
      if (cfg.manifest) {
        try { const list = await fromManifest(); if (list.length) return list; }
        catch (e) { if (!cfg.scan) throw e; }
      }
      if (cfg.scan) return fromListing();
      throw new Error('no way to find the files is enabled');
    }

    /* ---- file tree ---- */
    let tree = null;
    let known = new Set();

    function buildTree(paths) {
      const root = { dirs: {}, files: [] };
      for (const p of paths) {
        const parts = p.split('/');
        let node = root;
        for (const part of parts.slice(0, -1)) node = node.dirs[part] ??= { dirs: {}, files: [] };
        node.files.push({ name: parts[parts.length - 1], path: p });
      }
      return root;
    }

    const getNode = dir => {
      let n = tree;
      for (const part of dir.split('/').filter(Boolean)) n = n && n.dirs[part];
      return n || null;
    };
    const sortedDirs  = node => Object.keys(node.dirs).sort(natural);
    const sortedFiles = node => [...node.files].sort((a, b) => natural(a.name, b.name));

    function renderNode(node, prefix = '') {
      const ul = document.createElement('ul');
      for (const dir of sortedDirs(node)) {
        const li = document.createElement('li');
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = pretty(dir);
        summary.dataset.dir = prefix + dir;
        summary.title = 'Double-click to list this folder';
        details.append(summary, renderNode(node.dirs[dir], prefix + dir + '/'));
        li.append(details);
        ul.append(li);
      }
      for (const f of sortedFiles(node)) {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.textContent = pretty(f.name);
        a.title = f.path;
        a.href = fileHash(f.path);
        a.dataset.path = f.path;
        li.append(a);
        ul.append(li);
      }
      return ul;
    }

    const firstFile = node => {
      const files = sortedFiles(node);
      const pick = files.find(f => /^(readme|index)\.[^.]+$/i.test(f.name));
      if (pick) return pick.path;
      if (files.length) return files[0].path;
      for (const d of sortedDirs(node)) { const p = firstFile(node.dirs[d]); if (p) return p; }
      return null;
    };

    function setActive({ file, dir }) {
      treeEl.querySelectorAll('.dv-toc').forEach(e => e.remove());
      treeEl.querySelectorAll('[aria-current]').forEach(e => e.removeAttribute('aria-current'));
      const el2 = [...treeEl.querySelectorAll('a[data-path], summary[data-dir]')]
        .find(e => file != null ? e.dataset.path === file : e.dataset.dir === dir);
      if (!el2) return;
      el2.setAttribute('aria-current', 'page');
      for (let d = el2.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
      el2.scrollIntoView({ block: 'nearest' });
    }

    /* ---- top bar: "Actions > Chat" ---- */
    function setCrumbs(dir, file) {
      const parts = dir ? dir.split('/') : [];
      const crumbs = parts.map((p, i) => ({ label: pretty(p), dir: parts.slice(0, i + 1).join('/') }));
      if (file) crumbs.push({ label: pretty(file) });
      if (!crumbs.length) crumbs.push({ label: cfg.root_title });

      titleEl.replaceChildren();
      crumbs.forEach((c, i) => {
        if (i) {
          const sep = document.createElement('span');
          sep.className = 'sep';
          sep.textContent = '>';
          titleEl.append(sep);
        }
        const node = document.createElement(i < crumbs.length - 1 ? 'a' : 'span');
        node.textContent = c.label;
        if (node.tagName === 'A') node.href = dirHash(c.dir);
        titleEl.append(node);
      });
    }

    /* ---- table of contents ---- */
    function nest(list) {
      list = list.filter(h => h.level <= cfg.toc_depth);
      if (list[0] && list[0].level === 1) list = list.slice(1);         // the document title
      const root = { level: 0, children: [] };
      const stack = [root];
      for (const h of list) {
        const node = { ...h, children: [] };
        while (stack.length > 1 && stack[stack.length - 1].level >= h.level) stack.pop();
        const parent = stack[stack.length - 1];
        node.parent = parent === root ? null : parent;
        parent.children.push(node);
        stack.push(node);
      }
      return root.children;
    }

    function tocList(nodes, makeLink) {
      const ul = document.createElement('ul');
      for (const n of nodes) {
        const li = document.createElement('li');
        n.li = li;
        n.a = makeLink(n);
        li.append(n.a);
        if (n.children.length) { li.classList.add('has-kids'); li.append(tocList(n.children, makeLink)); }
        ul.append(li);
      }
      return ul;
    }

    const findNode = (nodes, id) => {
      for (const n of nodes) {
        if (n.id === id) return n;
        const f = findNode(n.children, id);
        if (f) return f;
      }
      return null;
    };

    function extractHeadings(text) {                  // for documents that are not open (folder listings)
      const out = [];
      marked.walkTokens(marked.lexer(text), t => {
        if (t.type !== 'heading') return;
        const tmp = document.createElement('div');
        tmp.innerHTML = marked.parseInline(t.text);
        out.push({ level: t.depth, text: tmp.textContent });
      });
      const ids = makeIds(out.map(h => h.text));
      out.forEach((h, i) => { h.id = ids[i]; });
      return out;
    }

    const headingCache = new Map();
    function getHeadings(path) {
      if (!headingCache.has(path)) {
        headingCache.set(path, fetch(docUrl(path))
          .then(r => { if (!r.ok) throw new Error(); return r.text(); })
          .then(extractHeadings)
          .catch(() => []));
      }
      return headingCache.get(path);
    }

    let tocNodes = [];

    function selectHeading(n) {
      treeEl.querySelectorAll('.dv-toc li.open').forEach(li => li.classList.remove('open'));
      treeEl.querySelectorAll('.dv-toc a[aria-current]').forEach(a => a.removeAttribute('aria-current'));
      for (let p = n; p; p = p.parent) p.li.classList.add('open');       // children only for the selected path
      n.a.setAttribute('aria-current', 'location');
      n.a.scrollIntoView({ block: 'nearest' });
    }

    function buildToc(path) {
      tocNodes = [];
      if (!cfg.toc) return;
      const link = [...treeEl.querySelectorAll('a[data-path]')].find(a => a.dataset.path === path);
      if (!link) return;
      const heads = [...viewEl.querySelectorAll('h1,h2,h3,h4,h5,h6')]
        .map(h => ({ level: +h.tagName[1], text: h.textContent, id: h.id, el: h }));
      tocNodes = nest(heads);
      if (!tocNodes.length) return;
      const ul = tocList(tocNodes, n => {
        const a = document.createElement('a');
        a.textContent = n.text;
        a.title = n.text;
        a.href = '#' + n.id;
        a.addEventListener('click', e => { e.preventDefault(); n.el.scrollIntoView(); selectHeading(n); });
        return a;
      });
      ul.className = 'dv-toc';
      link.parentElement.append(ul);
    }

    /* ---- rendering ---- */
    function renderMarkdown(text) {
      let html = marked.parse(text, { gfm: true });
      if (cfg.sanitize) html = DOMPurify.sanitize(html);
      return html;
    }

    function highlightAll() {
      if (!cfg.highlight || !window.hljs) return;
      viewEl.querySelectorAll('pre code[class*="language-"]:not(.hljs)').forEach(c => window.hljs.highlightElement(c));
    }

    function postProcess(path) {
      const dirPath = path.split('/').slice(0, -1).join('/');
      const dirUrl = new URL(dirPath ? enc(dirPath) + '/' : '', docsBase);

      const heads = [...viewEl.querySelectorAll('h1,h2,h3,h4,h5,h6')];
      const ids = makeIds(heads.map(h => h.textContent));
      heads.forEach((h, i) => { h.id = ids[i]; });

      viewEl.querySelectorAll('a[href]').forEach(a => {
        const href = a.getAttribute('href');
        if (href.startsWith('#')) return;                                 // in-page anchor
        let url;
        try { url = new URL(href, dirUrl); } catch { return; }
        if (url.origin !== location.origin) {                             // external
          a.target = '_blank'; a.rel = 'noopener noreferrer'; return;
        }
        if (url.pathname.startsWith(docsBase.pathname)) {
          let rel = null;
          try { rel = decodeURIComponent(url.pathname.slice(docsBase.pathname.length)); } catch {}
          if (rel !== null) {
            if (isDoc(rel)) { a.setAttribute('href', fileHash(rel)); return; }
            const bare = rel.replace(/\/+$/, '');
            if (rel === '' || rel.endsWith('/') || getNode(bare)) {       // folder link -> folder listing
              a.setAttribute('href', dirHash(bare)); return;
            }
          }
        }
        a.setAttribute('href', url.href);
      });

      viewEl.querySelectorAll('img[src]').forEach(img => {
        try { img.setAttribute('src', new URL(img.getAttribute('src'), dirUrl).href); } catch {}
      });
    }

    let token = 0;

    async function openDoc(path, section) {
      const mine = ++token;
      setActive({ file: path });
      setCrumbs(path.split('/').slice(0, -1).join('/'), path.split('/').pop());
      titleEl.title = cfg.docs + path;
      try {
        const r = await fetch(docUrl(path));
        if (!r.ok) throw new Error(r.status + ' ' + r.statusText);
        const text = await r.text();
        if (mine !== token) return;
        viewEl.innerHTML = renderMarkdown(text);
        postProcess(path);
        highlightAll();
        buildToc(path);

        const target = section && viewEl.querySelector('[id="' + CSS.escape(section) + '"]');
        if (target) {
          target.scrollIntoView();
          const n = findNode(tocNodes, section);
          if (n) selectHeading(n);
          return;
        }
      } catch (err) {
        if (mine !== token) return;
        message('Could not load <code>' + esc(cfg.docs + path) + '</code> (' + esc(err.message) + ').');
      }
      viewEl.scrollTop = 0;
    }

    function openDir(dir) {
      const mine = ++token;
      setActive({ dir });
      setCrumbs(dir, null);
      titleEl.title = cfg.docs + (dir ? dir + '/' : '');
      viewEl.scrollTop = 0;

      const node = getNode(dir);
      if (!node) { message('There is no folder <code>' + esc(cfg.docs + dir) + '/</code>.'); return; }

      const h = document.createElement('h1');
      h.textContent = dir ? pretty(dir.split('/').pop()) : cfg.root_title;
      const ul = document.createElement('ul');
      ul.className = 'dv-dirlist';
      const prefix = dir ? dir + '/' : '';

      for (const d of sortedDirs(node)) {
        const li = document.createElement('li');
        li.className = 'dir';
        const a = document.createElement('a');
        a.href = dirHash(prefix + d);
        a.textContent = pretty(d);
        li.append(a);
        ul.append(li);
      }

      for (const f of sortedFiles(node)) {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.href = fileHash(f.path);
        a.textContent = pretty(f.name);
        li.append(a);
        ul.append(li);

        if (!cfg.toc) continue;
        getHeadings(f.path).then(list => {
          if (mine !== token) return;                     // user already went elsewhere
          const nodes = nest(list);
          if (!nodes.length) return;
          const sub = tocList(nodes, n => {
            const l = document.createElement('a');
            l.href = fileHash(f.path) + '#' + encodeURIComponent(n.id);
            l.textContent = n.text;
            return l;
          });
          sub.className = 'dv-toc';
          li.append(sub);
        });
      }

      if (!ul.children.length) {
        const p = document.createElement('p');
        p.className = 'dv-msg';
        p.textContent = 'This folder is empty.';
        viewEl.replaceChildren(h, p);
      } else {
        viewEl.replaceChildren(h, ul);
      }
    }

    /* ---- events ---- */
    viewEl.addEventListener('click', e => {                // in-page anchors scroll inside the window
      const a = e.target.closest('a[href^="#"]');
      if (!a) return;
      let id;
      try { id = decodeURIComponent(a.getAttribute('href').slice(1)); } catch { return; }
      const target = viewEl.querySelector('[id="' + CSS.escape(id) + '"]');
      if (!target) return;                                 // e.g. a link into the viewer's own routes
      e.preventDefault();
      target.scrollIntoView();
    });

    treeEl.addEventListener('dblclick', e => {             // double-click a folder -> list it
      const s = e.target.closest('summary[data-dir]');
      if (!s) return;
      s.parentElement.open = true;
      const h = dirHash(s.dataset.dir);
      if (location.hash === h) openDir(s.dataset.dir); else location.hash = h;
    });

    /* ---- routing ---- */
    function route() {
      if (!location.hash.startsWith(HASH)) return null;
      const raw = location.hash.slice(HASH.length);
      const cut = raw.indexOf('#');
      let p, section;
      try {
        p = decodeURIComponent(cut < 0 ? raw : raw.slice(0, cut));
        section = cut < 0 ? '' : decodeURIComponent(raw.slice(cut + 1));
      } catch { return null; }
      if (p === '' || p.endsWith('/')) return { dir: p.replace(/\/+$/, '') };
      return { file: p, section };
    }

    function go(r) {
      if (r.dir !== undefined) openDir(r.dir);
      else if (known.has(r.file)) openDoc(r.file, r.section);
      else {
        ++token;
        setActive({ file: null, dir: null });
        message('There is no document <code>' + esc(cfg.docs + r.file) + '</code>.');
      }
    }

    /* ---- start ---- */
    let paths = [];
    try { paths = await discover(); } catch (e) { console.warn('[DocView]', e.message); }

    if (!paths.length) {
      treeEl.textContent = '';
      titleEl.textContent = 'No documentation';
      const how = [];
      if (cfg.manifest) how.push('create <code>' + esc(cfg.docs + cfg.manifest) + '</code> (a JSON array of file paths)');
      how.push('list the files under <code>files</code> in the config');
      if (cfg.scan) how.push('or enable directory listing for <code>' + esc(cfg.docs) + '</code> on your server');
      message('No documentation found in <code>' + esc(cfg.docs) + '</code>. You can ' + how.join(', ') +
              '. (This does not work from <code>file://</code>; use a web server.)');
      return null;
    }

    known = new Set(paths);
    tree = buildTree(paths);
    treeEl.replaceChildren(renderNode(tree));

    const start = route();
    if (start) go(start);
    else openDoc(cfg.default && known.has(cfg.default) ? cfg.default : firstFile(tree));

    window.addEventListener('hashchange', () => { const r = route(); if (r) go(r); });

    return {
      el,
      config: cfg,
      open(path) { go(String(path).endsWith('/') || path === '' ? { dir: String(path).replace(/\/+$/, '') } : { file: String(path) }); },
    };
  }

  /* =====================================================================
   * Public API + auto-mount
   * ===================================================================== */
  const DocView = {
    version: VERSION,
    mount(target, options) {
      const el = typeof target === 'string' ? document.querySelector(target) : target;
      if (!el) return Promise.reject(new Error('DocView: mount target not found'));
      if (!el.__docview) el.__docview = mountOne(el, options);
      return el.__docview;
    },
    parseConfig,
  };
  window.DocView = DocView;

  const auto = () => document.querySelectorAll('[data-docview]').forEach(el => DocView.mount(el));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto);
  else auto();
})();
