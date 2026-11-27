# DocView

A drop-in documentation browser for static websites. Point it at a folder of Markdown files and it shows a
resizable window with a file tree on the left and the rendered document on the right.

- Pure JavaScript and CSS. No build step, no framework, no server code.
- File tree with prettified names, hidden extensions and collapsible folders.
- Folder pages: folder links (`[Actions](actions/)`) and double-clicking a folder list its contents.
- Table of contents built from headings, shown under the selected file (and per file in folder listings).
- Syntax highlighting for fenced code blocks.
- Deep links: `page.html#docs/actions/chat.md#say`.
- Configured with a TOML **or** YAML file. Everything is optional.
- Finds files via an explicit list, a `manifest.json`, or by scanning the server's directory listing.

## Quick start

1. Copy `docview.js` and `docview.css` next to your page (keep them in the same folder).
2. Add a mount point and the script to your page:

   ```html
   <div data-docview></div>
   <script src="docview.js" defer></script>
   ```

3. Put Markdown files in a `docs/` folder next to the page.
4. Tell the viewer which files exist (pick one, see [Finding your files](#finding-your-files)):

   ```sh
   python3 tools/make-manifest.py docs      # writes docs/manifest.json
   ```

That's it. The script loads `docview.css`, the Markdown parser ([marked](https://marked.js.org/)) and the
highlighter ([highlight.js](https://highlightjs.org/)) by itself. Both libraries come from cdnjs, and you can
change that or self-host them (see [`libs`](#configuration-reference)).

> Browsers block `fetch` on `file://` pages. Test locally with a web server, e.g.
> `python3 -m http.server` in the folder that contains your page.

## Repository layout

```
docview.js            the viewer
docview.css           its stylesheet (colors/fonts are driven by the config)
docview.toml          annotated example config, every option with its default
examples/docview.yaml the same config in YAML
tools/make-manifest.py  generates docs/manifest.json
index.html + docs/    a working demo
```

To use DocView in another project you only need `docview.js` and `docview.css`.

## Finding your files

A browser cannot list a folder by itself, so DocView supports three ways to learn which files exist. They are
tried in this order, and the first one that yields files wins:

| # | Method | Config | Works on |
|---|--------|--------|----------|
| 1 | Explicit list | `files = ["a.md", "sub/b.md"]` | everywhere |
| 2 | Manifest | `manifest = "manifest.json"` | everywhere |
| 3 | Directory scanning | `scan = true` | servers with directory listing (autoindex) enabled |

- **`files`** lives in the config file; no extra file to generate.
- **`manifest`** is a JSON array of paths relative to `docs/`, e.g. `["intro.md", "actions/chat.md"]`.
  Generate it with `tools/make-manifest.py`, or write it by hand.
- **`scan`** reads the HTML directory index the web server generates (nginx `autoindex on`, Apache
  `Options +Indexes`, `python3 -m http.server`, ...). This is what lets you skip the manifest entirely.
  Hosts such as **GitHub Pages and Neocities do not provide directory listings**, so use `files` or a manifest
  there.

Typical setups:

```toml
# Server with autoindex: no manifest needed
manifest = false
scan = true
```

```toml
# Static host without autoindex: use the manifest only, never scan
manifest = "manifest.json"
scan = false
```

If scanning is enabled and the manifest is missing, DocView silently falls back to scanning.

## Configuration

Put `docview.toml`, `docview.yaml` or `docview.yml` **next to the page** (next to your `.html` file, not
necessarily next to `docview.js`). They are looked up in that order. To use a different name or location:

```html
<div data-docview data-config="config/my-docs.yaml"></div>
```

With no config file at all, DocView uses the defaults (`docs/` folder, manifest, then scanning).

You can also configure from JavaScript; these options override the file:

```html
<div id="docs"></div>
<script src="docview.js"></script>
<script>
  DocView.mount('#docs', { docs: 'manual/', manifest: false, scan: true, theme: { primary: '#222' } });
</script>
```

`DocView.mount()` returns a promise for `{ el, config, open(path) }`, so `instance.open('actions/chat.md')`
or `instance.open('actions/')` navigates programmatically.

### Configuration reference

Both formats use the same keys; sections (`[window]`) become nested maps in YAML. Colors starting with `#`
must be quoted. See `docview.toml` (TOML) and `examples/docview.yaml` (YAML) for annotated files.

| Key | Default | Description |
|-----|---------|-------------|
| `docs` | `"docs/"` | Folder with the Markdown files, relative to the page. |
| `extensions` | `["md", "markdown"]` | File extensions that count as documents. |
| `files` | `[]` | Explicit file list, relative to `docs`. Skips manifest and scan when set. |
| `manifest` | `"manifest.json"` | Manifest file name relative to `docs`; `false` disables it. |
| `scan` | `true` | Allow parsing the server's directory listing. |
| `scan_depth` | `6` | How many folder levels to descend while scanning. |
| `default` | `""` | Document to open first (e.g. `"intro.md"`). Empty: a `README`/`index` file, else the first file. |
| `hash` | `"docs"` | URL prefix (`#docs/...`). Use different values if you mount more than one viewer on a page. |
| `root_title` | `"Contents"` | Title of the top-level folder listing. |
| `prettify` | `true` | `01-my_file.md` is shown as "My file". |
| `toc` | `true` | Table of contents under the selected file and in folder listings. |
| `toc_depth` | `4` | Deepest heading level in the TOC (1-6). The first `h1` (the title) is never listed. |
| `highlight` | `true` | Highlight fenced code blocks that name a language (` ```c `). |
| `sanitize` | `false` | Pass rendered HTML through [DOMPurify](https://github.com/cure53/DOMPurify). |
| `window.height` | `"540px"` | Window height (any CSS length). |
| `window.min_height` | `"260px"` | |
| `window.max_width` | `"980px"` | |
| `window.resizable` | `true` | Drag handle in the bottom-right corner. |
| `theme.primary` | `"navy"` | Title bar, borders, code block background. |
| `theme.accent` | `"cyan"` | Text on primary-colored areas. |
| `theme.sidebar` | `"#ffd9e6"` | File tree background. |
| `theme.paper` | `"#fffafc"` | Document background. |
| `theme.ink` | `"#1a1a2e"` | Document text. |
| `theme.font_sans` | `"Verdana, Geneva, sans-serif"` | |
| `theme.font_mono` | `'"Ubuntu Mono", ui-monospace, Consolas, monospace'` | |
| `theme.fonts_css` | Google Fonts URL for Ubuntu Mono | Stylesheet that provides the mono font. `""` loads nothing (e.g. self-hosted fonts). |
| `libs.marked` | cdnjs, marked 12.0.2 | Where to load the Markdown parser from, if the page doesn't already define `marked`. |
| `libs.highlight` | cdnjs, highlight.js 11.9.0 | Same for the highlighter (`window.hljs`). |
| `libs.dompurify` | cdnjs, DOMPurify 3.0.9 | Same for DOMPurify (only used with `sanitize`). |

### Config format notes

The built-in parsers support the subset you need for this file: comments, strings (quoted when in doubt),
numbers, booleans, inline arrays (`[a, b]`), TOML `[sections]` and multi-line arrays, YAML nested maps and
`- item` lists. They do not support multi-line strings, anchors/aliases or other advanced syntax.
`DocView.parseConfig(text, 'toml' | 'yaml')` is exposed if you want to reuse them.

## Writing documents

Ordinary Markdown (GitHub-flavored: tables, task lists, fenced code). Some behaviors worth knowing:

- **File and folder names** become titles: extensions are hidden, `-`/`_` become spaces, a leading number
  such as `01-` is dropped (but still controls ordering, using natural sort), and the first letter is
  capitalized. Set `prettify = false` to show names as they are.
- **Relative links** work as you would expect. A link to another document opens it inside the viewer
  (`[Chat](actions/chat.md)`, optionally with `#heading`), and a link to a folder (`[Actions](actions/)`)
  opens a listing of that folder. External links open in a new tab.
- **Images** are resolved relative to the document that contains them.
- **Headings** get anchors automatically, so `[see above](#installation)` scrolls inside the window.
- **Code blocks** are highlighted when they name a language. Anything highlight.js supports in its default
  bundle works (C, Lua, JavaScript, Python, JSON, Bash, ...).
- **Table of contents:** the selected file shows its top-level headings in the tree. Clicking a heading
  expands only its own sub-headings, so deep outlines stay compact. Folder listings show every file's full
  outline.

## URLs

| URL fragment | Shows |
|--------------|-------|
| `#docs/guide.md` | the document `docs/guide.md` |
| `#docs/guide.md#setup` | the same, scrolled to the "Setup" heading |
| `#docs/actions/` | listing of the `actions` folder |
| `#docs/` | the top-level listing |

(`docs` is the `hash` setting, not the folder name.)

## Styling

Colors, fonts and size are CSS variables on the viewer element, which the config sets for you. You can also
override them in your own CSS (`.dv { --dv-primary: #222; }`) or restyle anything with the `dv-*` classes:
`.dv`, `.dv-bar`, `.dv-title`, `.dv-tree`, `.dv-toc`, `.dv-view`, `.dv-dirlist`, `.dv-msg`.

To load the stylesheet yourself, add your own `<link rel="stylesheet" href="docview.css">` (any URL
containing `docview` is detected) or set `data-css="none"` / `data-css="path/to/file.css"` on the script tag.

## Security

Rendered Markdown is inserted as HTML, so `<script>`-style content in a document will run. That is fine for
documentation you write yourself. If the Markdown comes from elsewhere, set `sanitize = true`.

## Browser support

Current evergreen browsers (needs `fetch`, ES2020, `<details>`, `CSS.escape`). Load the script as a classic
script (`<script src=... defer>`), not as `type="module"`, so it can locate its own stylesheet.

## Troubleshooting

| Message | Cause |
|---------|-------|
| "No documentation found" | None of `files` / `manifest` / `scan` produced files. Create `docs/manifest.json`, list files in the config, or enable directory listing on your server. Also not usable via `file://`. |
| Tree is empty but the manifest exists | Paths in the manifest must be relative to `docs/` and end in a configured extension. |
| Scanning finds nothing | The server doesn't return a directory index (e.g. GitHub Pages, Neocities). Use a manifest or `files`. |
| Config seems ignored | It must sit next to the **page**, or be referenced with `data-config`. Check the browser's network tab for a 404 on `docview.toml`. |
| Monospace font missing | `theme.fonts_css` blocked or empty; set `theme.font_mono` to a font you have. |
