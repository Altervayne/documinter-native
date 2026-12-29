<div align="center">
  <img src="src/assets/logo-color.svg" alt="Documinter" width="96" />

  # Documinter

  **A native, WYSIWYG documentation builder. Click to edit, drag to arrange, and export a self-contained HTML page or a paged PDF.**

  [![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](./LICENSE)
  ![Platform: Windows](https://img.shields.io/badge/platform-Windows_x64-informational)
  ![Version](https://img.shields.io/badge/version-3.0.0--rc.1-success)
  ![Built with Tauri](https://img.shields.io/badge/built_with-Tauri_2-24C8DB)
</div>

---

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="src/assets/documint-screenshot-light.png" />
    <img src="src/assets/documint-screenshot.png" alt="A technical guide open in Documinter, with the Structure panel beside a Python code block, a chart and a callout" width="900" />
  </picture>
</p>

Documinter is a documentation builder where the editor *is* the preview. There is no form
to fill in and no Markdown to remember: you click a heading to rename it, click a paragraph
to type, drag a block to move it, and what you see is exactly what exports.

It makes two kinds of document. A **Documint** is a technical document built from blocks, for
guides and references. A **Typst document** is laid out on the page itself, for anything that has
to print well, and the **Press** fills it with your data to make invoices and reports.

Your work lives in a **Binder**, a real folder on your disk. Every document is a
human-readable `.mint` file, and a rebuildable `.documinter/` index gives you instant search
and sort without ever being the source of truth. Your documents never leave your machine: no
account, no cloud, no telemetry. The app only goes online to check GitHub for a new version. When
you are done, Documinter emits a single self-contained HTML file or a real A4 PDF.

## Features

### Authoring

- **Click-to-edit everything**, inline in the live document, with no separate forms.
- **Sections and 15 block types**: paragraphs, headings, callouts (info / valid / warning /
  danger), quotes, code, math, graphs, lists, checklists, tables, images, diagrams, containers, and
  rules.
- **Home-grown block renderers**: LaTeX math (via Temml to MathML), zero-dependency SVG
  **graphs** with analytical overlays (trend, moving average, standard deviation, ...),
  node-and-edge **diagrams** with snapping and align / distribute, and **image markup**
  annotation, all self-contained in the export.
- **Drag and drop** to reorder across sections, containers, and pages, with undo / redo and
  undo-on-delete.

### Typst documents

- **Type and lay out directly on the page**, rendered by an embedded [Typst](https://typst.app/)
  compiler, so the page you edit is the page that prints.
- **Page templates**, columns, grids, rulers and guides, and items placed exactly where you want
  them or anchored to the text.
- **Styles** for text and headings, and **shapes**: ready-made ones, imported SVG, or your own
  drawn with the pen.
- Export as **PDF** or as plain **`.typ` source** that compiles with stock Typst, without
  Documinter.

### The Press

- **Fill a document with data**: declare the fields, place them in the text, and check the result
  against as many sample data sets as you need.
- **Repeat** a block, a card, or a table row for each entry, print nested data as a table, and
  **show, hide, or restyle** content by rule.
- The **Schema editor** describes the data on its own, as a map, a written list, or a table of
  cases. Schemas are versioned, and documents that follow one can be updated to its new version.
- Export a folder with the Typst source, a JSON schema, and the samples, ready to be fed with JSON
  by your own software.

### Code blocks

- A **zero-dependency syntax highlighter** covering 15 languages: W-Langage, JavaScript,
  TypeScript, Python, Rust, C, SQL, Bash, JSON, YAML, HTML, XML, CSS, Markdown, and plaintext,
  chosen from a badge-marked picker.
- Long lines **wrap with a hanging indent** and a **line-number strip** (wrapped rows carry no
  number), so nothing is ever clipped off the edge of the page in the PDF.

### The Binder

- Documents are plain `.mint` files in a folder you choose; the filename follows the title,
  and the `.documinter/` SQLite index (full-text search and sort) is disposable, the files are
  the truth.
- **Multi-tab** editing with per-tab autosave.
- A **live file watcher**: add, rename, move, or edit a `.mint` in your file manager and
  Documinter reconciles it. Edits to a document open in a tab are handled gracefully, with a
  silent reload, a conflict prompt, or a fall back to an unsaved draft.
- **Templates** capture a document's look, and **Tins** (`.tin`) bundle a whole Binder, or a
  subtree, into one file for backup or migration.

### Layout, theme, and export

- A **document theme** (light / dark) and **accent color**, independent of the app's own theme.
- **Infinite or paged A4** (portrait / landscape) with deterministic pagination, automatic
  reflow, manual page breaks, and an overflow navigator.
- Export **presentation chrome** (watermark, header, logo, nav) and running header / footer
  bands, baked into the export only, never into the `.mint`.
- Photoshop-style **dockable panels** and floating per-block editor windows.
- **App colors of your own**: start from a preset or pick an accent, and Documinter works out a
  readable light and dark palette from it.
- **Self-contained HTML** (all CSS inlined, sidebar nav with scroll-spy, mobile responsive, no
  framework needed to view it) and a **direct-to-file A4 PDF**. Markdown and JSON round-trip too.

### Desktop integration

- A **`.mint` file association**: double-click a document in your file manager to open it in
  its Binder.
- **Automatic updates**: the app tells you when a new version is out, and installs it when you say
  so.
- Native save / open dialogs, single-instance launch, and a bilingual **EN / FR** UI and
  exported HTML.

## Screenshots

<p align="center">
  <img src="src/assets/typst-screenshot.png" alt="A quarterly report being laid out on an A4 page, its round Q3 badge selected and its position and size shown in the inspector" width="900" />
</p>

<p align="center">
  <img src="src/assets/press-screenshot.png" alt="An invoice filled from sample data, with the data fields on the left and the rules that show or hide lines on the right" width="900" />
</p>

<p align="center">
  <img src="src/assets/schema-screenshot.png" alt="The Map view of an invoice schema, its client, address, lines, taxes and payment drawn as linked cards with sample values" width="900" />
</p>

<p align="center">
  <img src="src/assets/appearance-screenshot.png" alt="The app colors settings with a custom pink accent applied to the whole window" width="900" />
</p>

<p align="center">
  <img src="src/assets/binder-view-screenshot.png" alt="The All Documents view of a Binder, with documents shown as cards with previews of their first pages" width="900" />
</p>

<p align="center">
  <img src="src/assets/binder-select-screenshot.png" alt="The Binder switcher, listing the current Binder and two others to switch to" width="900" />
</p>

## Tech stack

- **[Tauri 2](https://tauri.app/)** wraps a Rust core in a WebView2 interface, for a small
  installer and a native app.
- **Rust** owns the filesystem Binder backend, the rebuildable `.documinter/` SQLite index, the
  direct-to-file PDF (WebView2 `PrintToPdf` via `webview2-com`), the native dialogs, the live
  file watcher, and the `.mint` launch handling. It also embeds the **[Typst](https://typst.app/)**
  compiler. It is built on the Tauri `fs`, `dialog`, `sql`, `persisted-scope`, `single-instance`,
  and `updater` plugins.
- **[React 19](https://react.dev/)** (with the React Compiler), **TypeScript** (strict),
  **[Vite 8](https://vite.dev/)** (Rolldown), and **[Tailwind CSS v4](https://tailwindcss.com/)**.
  Drag-and-drop by **[@dnd-kit](https://dndkit.com/)**, icons by **[Lucide](https://lucide.dev/)**,
  math by **[Temml](https://temml.org/)**. The graph, diagram, image-markup, and syntax-highlighting
  renderers are all hand-rolled and zero-dependency.
- Two building blocks were extracted into their own packages:
  **[react-pop-a-window](https://www.npmjs.com/package/react-pop-a-window)** (the floating editor
  windows) and **[react-piqua-color](https://www.npmjs.com/package/react-piqua-color)** (the color
  picker).

## Building from source

**Prerequisites**

- [Rust](https://www.rust-lang.org/tools/install) (stable toolchain)
- [Node.js](https://nodejs.org/) (LTS)
- Tauri's platform prerequisites: on Windows, the **WebView2 runtime** and the **MSVC C++ build
  tools**. See the [Tauri prerequisites guide](https://tauri.app/start/prerequisites/).

**Run in development**

```bash
npm install
npm run tauri dev
```

`.npmrc` pins `legacy-peer-deps=true` (Tailwind's Vite plugin peer range has not caught up to
Vite 8 yet), so a plain `npm install` is enough.

**Build installers**

```bash
npm run release:build
```

The signed NSIS (`.exe`) and WiX (`.msi`) installers, their checksums, and the update manifest are
written to `src-tauri/target/release/bundle/<version>/`. This needs the project's signing key.

**Tests and checks**

```bash
npm test                                # frontend unit tests (Vitest)
npx tsc -p tsconfig.app.json --noEmit   # frontend type-check (the real gate)
cargo check --manifest-path src-tauri/Cargo.toml
```

## Platform support

Documinter is built and supported on **Windows (x64)**. The Tauri and Rust core is largely
cross-platform, but the direct-to-file PDF uses the Windows-only WebView2 `PrintToPdf`, so macOS
and Linux are not yet packaged.

## License

Documinter's source code is licensed under the **[GNU Affero General Public License v3.0](./LICENSE)**
(`AGPL-3.0-only`). Copyright © 2026 Florian Douay. You are free to use, study, modify, and
redistribute the code under those terms. If you distribute a modified version, or let people use one
over a network, you must offer them its source code under the same license.

**The documents you export are yours.** Exported documents, and only those, are exempt from the
AGPL, including the Documinter code an export places in them: use, modify, and share them freely,
under any terms. The exception does not cover the Documinter logo or the "Made with Documinter"
credit, which may stay in your documents as placed but remain protected as described below. The full
wording is in the [`NOTICE`](./NOTICE) file.

The **"Documinter" name** and the **Documinter logo and visual identity** (including
`public/favicon.svg`, `src/assets/logo-color.svg`, `src/assets/logo.svg`, and
`src/atoms/Logo.tsx`) are a trademark of Florian Douay and remain his exclusive copyright, © 2026
Florian Douay, all rights reserved. They are **not** covered by the AGPL, and no
trademark rights are granted. If you fork or redistribute the code, please use your own name and
logo rather than the Documinter identity, and do not imply endorsement or affiliation. See the
[`NOTICE`](./NOTICE) file.
