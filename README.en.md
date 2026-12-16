<h1 align="center">
  <img src="docs/assets/cover-en.svg" width="100%" alt="Gemini Ultimate · Find the answer. Pick up where you left off.">
</h1>

<p align="center">
  <strong>A searchable workspace for Gemini in Edge and Chrome.</strong><br>
  Jump to a message, organize chats in folders, and export notes with code, tables, and math.
</p>

<p align="center">
  <a href="https://github.com/YHonc/Gemini-Ultimate/releases/download/v1.2.0/Gemini-Ultimate-1.2.0-Edge.zip"><strong>↓ Download v1.2.0</strong></a>　·　
  <a href="#install">Install</a><br>
  <a href="https://github.com/YHonc/Gemini-Ultimate/releases">Releases</a>　·　
  <a href="https://github.com/YHonc/Gemini-Ultimate/issues">Issues</a>　·　
  <a href="README.md">简体中文</a>
</p>

![A binary search lesson in Edge. Folders on the left, a Python toolbar in the conversation, and a question outline on the right.](docs/assets/en-workspace.png)

## Find one answer in a thousand turns

You remember discussing duplicate values, but you can't remember the chat title. Press <kbd>Alt</kbd> + <kbd>K</kbd>, search for a phrase from the discussion and select a match to jump to the original message.

We hid a question about duplicate values in a 1,000-turn sample. The local index found it at **turn 847**. [See the result in Chinese](docs/assets/zh-search.png) or [run the same offline demo](tests/showcase.mjs).

| What you remember | Where to look |
| --- | --- |
| A phrase, formula or code snippet | Type in the workspace search box. Filter local results by folder, tag, date, model or content type. |
| A chat you had on a different device | Choose the Gemini account search button to send that query to Gemini's own search interface. |
| Part of the title | Expand the Gemini sidebar and collect titles. The extension scrolls the list, removes duplicates and returns to your previous position. |

Local search covers collected titles and indexed messages. Open a title-only chat and load the part you need to index its text. The website determines how much history the sidebar returns.

## Take the useful parts with you

- **Text** — Select a passage to quote it in a follow-up, save a bookmark or copy Markdown. You decide when to send a prompt.
- **Math** — Click a formula to copy LaTeX. Right-click for Markdown, MathML or rich text.
- **Code and tables** — Toggle line numbers or wrapping, download a snippet, or paste a table into a spreadsheet.
- **Documents** — Press <kbd>Alt</kbd> + <kbd>E</kbd> to preview a message, a chat or a folder. Choose what to include and save individual files in a ZIP.

| Output | Good for | Sample |
| --- | --- | --- |
| DOCX | Editing paragraphs, tables and supported equations in Word | [Word](https://github.com/YHonc/Gemini-Ultimate/raw/refs/heads/main/docs/evidence/sample-docx.docx) |
| Markdown, TXT | Moving notes and code to a text editor | [Export preview](docs/assets/zh-export.png) |
| Offline HTML, PDF | Reading offline or printing with the browser | [HTML](https://github.com/YHonc/Gemini-Ultimate/raw/refs/heads/main/docs/evidence/sample-html.html) · [PDF](docs/evidence/sample-pdf.pdf) |
| JSON, CSV | Working with structured messages and spreadsheet rows | [Format notes in Chinese](docs/功能与维护.md#搜索导出与隐私) |

## Make the workspace yours

**Navigate by question, answer or heading.** Pin the workspace or let it float. Rearrange 15 modules, save layouts and promote the menu commands you use most. Adjust chat and composer widths separately.

**Reuse prompts.** Save a template with variables like `{{topic}}` and defaults like `{{language|English}}`. Preview the result in the composer before sending.

**Keep model preferences by chat.** Choose from the models and thinking levels Gemini offers your account. Open the usage page to capture the latest session and weekly percentages. The extension shows when it read them and when they reset. A percentage can't predict how many messages remain. Approximate token counts cover visible text.

## Install

1. [Download the extension ZIP](https://github.com/YHonc/Gemini-Ultimate/releases/download/v1.2.0/Gemini-Ultimate-1.2.0-Edge.zip) and extract it to a permanent folder. **The same build works in Edge and Chrome.**
2. Go to `edge://extensions` or `chrome://extensions`. Turn on **Developer mode**.
3. Select **Load unpacked**. Choose the folder that contains `manifest.json`. You can also [download the tagged source](https://github.com/YHonc/Gemini-Ultimate/archive/refs/tags/v1.2.0.zip) and select [`dist/`](dist/) after extraction.
4. Open or refresh [Gemini](https://gemini.google.com/app). Press <kbd>Alt</kbd> + <kbd>U</kbd> to open the workspace.

To update, back up your settings and library, replace the files in the same folder, reload the extension and refresh Gemini. Changing folders can change the extension ID and leave local data behind.

| Shortcut | Action | Shortcut | Action |
| --- | --- | --- | --- |
| `Alt + U` | Toggle workspace | `Alt + K` | Search history |
| `Alt + O` | Outline | `Alt + P` | Prompt library |
| `Alt + R` | Focus reading | `Alt + E` | Export preview |

The interface supports English, Simplified Chinese and Traditional Chinese. You can rebind shortcuts in Settings.

## Performance

During fast scrolling, the extension pauses per-message visibility checks. After scrolling stops, it renders controls near the viewport. Messages stay in the page for selection, editing and export.

| Edge, median of three isolated runs | 1.1.0 | 1.2.0 | No extension |
| --- | ---: | ---: | ---: |
| 320 turns, rapid scrolling | 88.52 FPS | **143.97 FPS** | 166.16 FPS |
| 1,000 turns, rapid scrolling | 29.88 FPS | **104.35 FPS** | 151.08 FPS |
| 320 turns, test page ready | 857 ms | **558 ms** | 510 ms |
| 100 turns, idle renderer private memory | 87.77 MiB | **86.84 MiB** | 59.38 MiB |

Each synthetic turn included two formulas, a table and a code block. FPS measures browser animation callbacks. Idle memory was 27.46 MiB above the baseline. Streaming and continuous resizing were slower than in 1.1.0.

**Known issue in 1.2.0** — On very long pages, selecting a result immediately after opening a docked workspace can cause the target to shift as text reflows. Wait a second before choosing the result or use a floating workspace.

[Full test report in Chinese](docs/验收与性能.md) · [Integrity checks](docs/evidence/long-integrity.json) · [Wheel tests](docs/evidence/wheel.json)

## Privacy and storage

The extension runs on top-level pages at `gemini.google.com`. Its [manifest](src/manifest.json) lists only the `storage` permission. It uses local browser storage and requires no API key, separate account or companion server.

By default, the extension indexes loaded messages locally. You can switch to manual indexing in Settings. Drafts and input history are opt-in. Backups are plain text. Keep them private, especially on shared devices.

## Build and verify

Use Node.js 22 or later.

```sh
npm ci
npm run build
npm test
npm run evidence:check
```

Run `npm run edge` for the isolated browser suite, `node tests/showcase.mjs` to recreate the examples, and `npm run pack` to create a ZIP with a SHA-256 checksum.

[Page adapter](src/content/adapter.js) · [Rendering](src/content/performance.js) · [Search](src/worker/search.js) · [Export](src/export/)

---

Gemini Ultimate is an independent project and is not affiliated with Google. When [reporting an issue](https://github.com/YHonc/Gemini-Ultimate/issues/new), include your browser version and steps to reproduce. Remove account details and private chat content first.
