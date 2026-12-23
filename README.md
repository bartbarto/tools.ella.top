# tools.ella.top

A collection of small, **frontend-only** tools in one site. Each tool lives in its own folder, runs in the browser, and does not use a backend.

**Stack:** [Vite](https://vite.dev/), TypeScript, [Yarn](https://yarnpkg.com/), [Bootstrap 5](https://getbootstrap.com/) for layout and components.

## Getting started

```bash
yarn          # install dependencies
yarn dev      # dev server (http://localhost:5173)
yarn build    # typecheck + production build → dist/
yarn preview  # serve dist/ locally
```

Deploy (GitHub Pages example):

```bash
yarn deploy
```

This builds, copies `index.html` to `404.html` for SPA routing, and publishes `dist/` via `gh-pages`.

## Project layout

```
index.html              # entry HTML + early theme script (avoid flash)
public/                 # static assets (_headers for COOP/COEP on some hosts)
src/
  main.ts               # boot: theme, shell, router
  app/
    home.ts             # tool list on /
    layout.ts           # navbar + main content area
    theme.ts            # light / dark / system (localStorage)
  core/
    types.ts            # Tool interface
    router.ts           # client-side paths, mount/unmount tools
  styles/
    main.css            # Bootstrap import + site/tool styles
  tools/
    registry.ts         # register all tools here
    <tool-name>/        # one folder per tool (see below)
```

## Current tools

| Path | Folder | Notes |
|------|--------|--------|
| `/tuner` | `tools/tuner/` | Microphone pitch detection (Web Audio + pitchy) |
| `/converter` | `tools/converter/` | FFmpeg WASM; see limits in `converter/limits.ts` |
| `/visualizer` | `tools/visualizer/` | Audio visualizer (canvas / WebGL2) |
| `/pdf` | `tools/pdf-combine/` | Merge PDFs; drag-and-drop page order (pdf-lib + PDF.js) |

The home page and navbar are built from `tools/registry.ts` automatically.

## Routing

- Single-page app: paths like `/tuner` are handled in `src/core/router.ts` with the History API.
- Internal links should use `href="/your-path"` and **`data-nav`** so navigation does not full-page reload (see `layout.ts` and `home.ts`).
- Hosting must serve `index.html` for unknown paths (e.g. `404.html` copy on GitHub Pages).
- Each tool’s `path` must be unique and start with `/`.

## Adding a new tool

### 1. Create a folder

Add `src/tools/<your-tool>/` with at least:

- **`index.ts`** - exports a `Tool` object (metadata + `mount`).
- **`view.ts`** (or similar) - implements `mount(root: HTMLElement)`.

Example `index.ts`:

```ts
import type { Tool } from '../../core/types'
import { mountMyTool } from './view'

export const myTool: Tool = {
  id: 'my-tool',
  name: 'Human-readable name',
  description: 'One line for the home page list.',
  path: '/my-tool',
  mount: mountMyTool,
}
```

Example `mount` contract:

```ts
export function mountMyTool(root: HTMLElement): (() => void) | void {
  root.innerHTML = `<!-- Bootstrap markup -->`

  // wire up listeners…

  return () => {
    // optional cleanup: stop mic, timers, workers, object URLs, etc.
  }
}
```

Return a cleanup function when the tool registers listeners, opens `requestAnimationFrame`, uses workers, or holds streams. The router calls it before navigating away.

### 2. Register it

In `src/tools/registry.ts`:

```ts
import { myTool } from './my-tool'

export const tools: Tool[] = [
  // …existing tools,
  myTool,
]
```

Order in the array is the order on the home page. The navbar lists every tool; keep names short if you add many.

### 3. Dependencies

- Prefer browser APIs and small npm packages.
- Add packages with `yarn add <package>`; keep tool-specific logic inside the tool folder.
- Avoid secrets, API keys, and server-only code - there is no backend.

### 4. UI and theme

- Use Bootstrap classes and variables (`var(--bs-body-bg)`, etc.) so **light / dark / system** work without extra work.
- Put tool-specific CSS in `src/styles/main.css` under a clear prefix (e.g. `.my-tool …`), or a dedicated CSS file imported from the tool if it grows large.
- Do not rely on the default Vite template styles; the shared shell is Bootstrap-based.

### 5. Quality bar for new tools

- **Scope:** One clear job per tool folder; split unrelated features into another tool.
- **Privacy:** Process files and media locally when possible; say so in the UI if you use the mic, camera, or uploads.
- **Limits:** For heavy work (video, WASM, large files), define explicit limits and show them to the user (see `converter/limits.ts`).
- **Errors:** Surface readable messages; disable buttons while work is in progress.
- **Accessibility:** Labels on inputs, meaningful button text, don’t depend on color alone.
- **Cleanup:** Always tear down on unmount so leaving the page does not leave mic, audio, or workers running.

## Special cases

### FFmpeg converter

- Depends on `@ffmpeg/ffmpeg` and a large WASM binary.
- Dev and preview set **Cross-Origin-Opener-Policy** and **Cross-Origin-Embedder-Policy** in `vite.config.ts`.
- Production hosts should send the same headers (`public/_headers` is there for Netlify-style setups).
- **TODO:** WebM AV1 re-encode (custom `libaom-av1`) — UI and args are in place; stock `@ffmpeg/core` does not ship an AV1 encoder yet (`encoder-probe.ts`).

### PDF combine

- Depends on `pdf-lib` (export) and `pdfjs-dist` (thumbnails and preview); the PDF.js worker is bundled via Vite (`?url` import in `pdf-combine/pdf-engine.ts`).
- PDFs are read and merged entirely in the browser; large documents are memory-heavy.

### Permissions

Tools that use `getUserMedia` need HTTPS (or localhost) and a clear user gesture to start.

## Theme toggle

- Preference: `light` | `dark` | `system`, stored as `tools.ella.theme` in `localStorage`.
- Implemented in `src/app/theme.ts`; fixed control in the bottom-left corner.
- Bootstrap theme is set on `<html>` via `data-bs-theme` (`auto` = system).

## License

Private project (`package.json` → `"private": true`). Respect licenses of bundled libraries (e.g. FFmpeg WASM is GPL-2.0-or-later).