<h1 align="center">
  <img src="docs/assets/cover-en.svg" width="100%" alt="Gemini Ultimate · Search and organize your Gemini chats">
</h1>

<p align="center">
  <a href="https://github.com/YHonc/Gemini-Ultimate/releases/download/v1.2.0/Gemini-Ultimate-1.2.0-Edge.zip"><strong>Download v1.2.0</strong></a>　·　
  <a href="#install">Install</a>　·　
  <a href="README.md">简体中文</a><br>
  <a href="https://github.com/YHonc/Gemini-Ultimate/releases">Releases</a>　·　
  <a href="https://github.com/YHonc/Gemini-Ultimate/issues">Issues</a>
</p>

Gemini Ultimate is an Edge and Chrome extension for the Gemini website. You can keep all the chats for a course in one folder, search past messages and export answers to Word or Markdown. You don’t need an API key.

The outline on the right lists the six questions in this chat. To revisit the explanation of why `hi` starts at the length of the list, click **02**.

![A Python example in Edge, with project folders on the left and six questions in the outline on the right.](docs/assets/en-workspace.png)

## Install

1. [Download the ZIP](https://github.com/YHonc/Gemini-Ultimate/releases/download/v1.2.0/Gemini-Ultimate-1.2.0-Edge.zip) and extract it to a folder you plan to keep. The filename says Edge, but Chrome uses the same ZIP.
2. Open `edge://extensions` or `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and select the folder that contains `manifest.json`.
4. Refresh [Gemini](https://gemini.google.com/app). Press <kbd>Alt+U</kbd> to open or close the workspace.

If you [downloaded the whole repository](https://github.com/YHonc/Gemini-Ultimate/archive/refs/tags/v1.2.0.zip), select the [`dist`](dist/) folder in step 3.

When updating, back up your settings and library, replace the files in the original folder, reload the extension and refresh Gemini. Installing from a different folder can give the extension a new ID and cut off access to your local data.

## Search past conversations

The chat above is called *Binary search and boundaries*. Press <kbd>Alt+K</kbd> and search for **first 3**. Those words appear in the first question, so you can find the code even if you forget the title.

Click a match to jump to the message. If all you remember is that the answer included a table, filter the results to chats with tables.

<details>
<summary>See a match at turn 847 in a 1,000-turn conversation</summary>

In this Chinese example, the search term is 重复元素 (“duplicate values”). The panel shows the matching question. The chat has scrolled to the original exchange.

![Search results and the original question at turn 847 in a sample conversation with 2,000 messages.](docs/assets/zh-search.png)

[Run the offline demo](tests/showcase.mjs) · [Check the exported message count](docs/evidence/long-integrity.json)

</details>

As you type, the extension searches titles and messages saved in this browser. You can filter by folder, tag, date, model or content type. To look up a chat you had on your phone, choose **Search Gemini chats**. Only then does the extension pass your query to Gemini.

To browse by title, expand the Gemini sidebar and choose **Load titles**. The extension scrolls through the list, saves the titles Gemini loads, removes duplicates and returns to your previous position. For a title-only result, open the chat and load the messages you want to search.

> **In 1.2.0**, opening a docked workspace can change line breaks throughout a long chat. If a search result scrolls out of view, wait a second and click it again, or use the floating workspace.

## Save the code and the explanation

Hover over the Python snippet to copy or download the function.

The example says to “keep searching to the left” after a match. If you want to ask why, select that line and choose **Quote**. It goes straight into the input box. You can also bookmark the passage and come back to it later.

Press <kbd>Alt+E</kbd> to preview an export. Choose whether to include your questions, timestamps, images, links and code. You can also export a folder as a ZIP with a separate file for each chat.

[Word sample](https://github.com/YHonc/Gemini-Ultimate/raw/refs/heads/main/docs/evidence/sample-docx.docx) · [PDF sample](docs/evidence/sample-pdf.pdf) · [Offline HTML](https://github.com/YHonc/Gemini-Ultimate/raw/refs/heads/main/docs/evidence/sample-html.html)

<details>
<summary>How do exports handle equations, tables and images?</summary>

- Click an equation to copy LaTeX, or right-click for MathML and other formats. Word exports keep supported equations editable and preserve the rest as readable text.
- Hover over a table to copy it into a spreadsheet or save it as CSV. Code blocks have toggles for line numbers and wrapping.
- Offline HTML embeds images the browser can read. Restricted images may appear as links. To save a PDF, use the browser's print dialog.
- Markdown, TXT and JSON exports are also available. Batch exports list and skip chats that only have a title.

[Export preview](docs/assets/zh-export.png) · [Format details in Chinese](docs/功能与维护.md#搜索导出与隐私)

</details>

## Shortcuts

| Keys | Action |
| --- | --- |
| <kbd>Alt+U</kbd> | Open or close the workspace |
| <kbd>Alt+K</kbd> | Search past chats |
| <kbd>Alt+O</kbd> | Browse questions, answers or headings in the outline |
| <kbd>Alt+R</kbd> | Hide distractions while you read |
| <kbd>Alt+P</kbd> | Open the prompt library and fill in a template |
| <kbd>Alt+E</kbd> | Preview an export |

Try saving `Explain {{topic}} in {{language|English}} and give one example.` Enter “binary search” for the topic and keep the default language, English. You can edit the prompt before sending it.

<details>
<summary>Layout, model preferences and usage limits</summary>

Open **Page controls** in the top right to move commands out of menus and combine duplicate copy and selection tools. You can pin the workspace or let it float, then rearrange or hide any of its 15 modules. Set the width of the conversation and the input box separately, switch to a dark or OLED theme, or turn on **Resume where I left off**.

Each chat can have its own model and thinking level. Click the refresh icon below the input box to read the current session and weekly limits from Gemini’s usage page. Refresh again after a reset. The percentages don't tell you how many messages you have left. The extension records response times locally and estimates token counts from visible text.

The interface supports English, Simplified Chinese and Traditional Chinese. To change a key binding, open **Settings → Shortcuts**.

</details>

## Where your data goes

Folders, bookmarks and the search index stay in your browser profile. Gemini Ultimate has no server of its own. It indexes messages as you load them. If you share a computer, you can turn off automatic indexing under **Data & privacy** and index chats manually.

Drafts and input history are off by default. Backups are unencrypted and can include entire conversations. The extension runs only on top-level pages at `gemini.google.com`. Its [manifest](src/manifest.json) lists `storage` as its only extension permission.

<details>
<summary><strong>Long-chat benchmarks</strong></summary>

During fast scrolling, the extension pauses visibility checks for individual messages. Once you stop, it displays stats for nearby messages. The original text stays on the page for selection, editing and export.

| Edge on the same machine | 1.1.0 | 1.2.0 | No extension |
| --- | ---: | ---: | ---: |
| 320 turns, rapid scrolling | 88.52 FPS | 143.97 FPS | 166.16 FPS |
| 1,000 turns, rapid scrolling | 29.88 FPS | 104.35 FPS | 151.08 FPS |
| 320 turns, test page ready | 857 ms | 558 ms | 510 ms |
| 100 turns, idle renderer private memory | 87.77 MiB | 86.84 MiB | 59.38 MiB |

Each figure is the median of three isolated runs. Each synthetic turn included two formulas, a table and a code block. FPS measures browser animation callbacks.

Rapid scrolling improved in 1.2.0. Idle memory barely changed and remained 27.46 MiB above the baseline. Streaming and continuous resizing were slower than in 1.1.0.

[Full report in Chinese](docs/验收与性能.md) · [Wheel test data](docs/evidence/wheel.json)

</details>

<details>
<summary><strong>Build from source</strong></summary>

Run these commands with Node.js 22 or later.

```sh
npm ci
npm run build
npm test
npm run evidence:check
```

Use `npm run edge` for the isolated Edge tests, `node tests/showcase.mjs` to recreate the screenshots, and `npm run pack` to build the ZIP and its SHA-256 checksum.

[Page adapter](src/content/adapter.js) · [Rendering](src/content/performance.js) · [Search](src/worker/search.js) · [Export](src/export/)

</details>

---

Gemini Ultimate is an independent project with no affiliation to Google. When [reporting a bug](https://github.com/YHonc/Gemini-Ultimate/issues/new), include your browser version and steps to reproduce it. Crop out account details and private messages.
