<h1 align="center">
  <img src="docs/assets/cover-zh.svg" width="100%" alt="Gemini Ultimate · 在上千轮对话里，找回那一句。">
</h1>

<p align="center">
  <strong>给 Gemini 网页加上对话目录、全文搜索和文档导出。</strong><br>
  支持 Edge 和 Chrome，数据保存在本机。无需 API 密钥或额外服务。
</p>

<p align="center">
  <a href="https://github.com/YHonc/Gemini-Ultimate/releases/download/v1.2.0/Gemini-Ultimate-1.2.0-Edge.zip"><strong>↓ 下载安装包 v1.2.0</strong></a>　·　
  <a href="#安装">安装步骤</a><br>
  <a href="docs/使用手册.md">使用手册</a>　·　
  <a href="https://github.com/YHonc/Gemini-Ultimate/issues">反馈问题</a>　·　
  <a href="README.en.md">English</a>
</p>

![浅色工作台。左边按文件夹整理对话，中间悬停复制 Python 代码，右边按提问跳转。](docs/assets/zh-workspace.png)

## 忘了聊天标题，怎么找回回答？

你只记得问过「重复元素」，不知道它在哪一轮。按 <kbd>Alt+K</kbd>，输入这四个字，点击高亮结果，就能回到当时的提问和代码。

我们把这个问题放进了一段 **1,000 轮、2,000 条消息** 的示例对话。下面是扩展在 Edge 里找到第 **847** 轮后的画面。你也可以[复现这次查找](tests/showcase.mjs)。

![深色模式下搜索“重复元素”。右侧显示命中片段，正文定位到第 847 轮，底部显示对话总轮数。](docs/assets/zh-search.png)

| 想找什么 | 用哪个入口 |
| --- | --- |
| 之前见过的一段话、代码或公式 | 在工作台搜索框输入关键词。可以按文件夹、标签、日期、模型或素材类型筛选 |
| 换了设备，本机还没收录的对话 | 点 **搜索 Gemini 账号**，把这次的关键词交给 Gemini 官方搜索 |
| 只记得大概标题，想翻看列表 | 展开左侧栏，点 **补齐标题**。插件会滚动读取、去重，结束后回到原来的位置 |

本机搜索覆盖已收录的标题和正文。看到「仅标题」时，打开对话并加载需要的部分即可补充正文。侧栏能提供多少条目取决于 Gemini。

## 从一条回答到一份笔记

**只取一小段。** 选中文字就能引用、追问或收藏。单击公式复制 LaTeX，悬停表格可复制到 Excel，代码支持行号、换行和单独下载。

**保留整段对话。** 按 <kbd>Alt</kbd> + <kbd>E</kbd> 打开预览，选择要保留的提问、时间、图片、链接和代码。也可以选中整个文件夹，把每段对话单独保存，再打包成 ZIP。

| 你接下来要做的事 | 推荐格式 | 打开样例 |
| --- | --- | --- |
| 在 Word 里继续编辑公式和表格 | DOCX，支持转换为 Office 公式的部分可编辑 | [Word 文档](https://github.com/YHonc/Gemini-Ultimate/raw/refs/heads/main/docs/evidence/sample-docx.docx) |
| 把代码和公式存入笔记库 | Markdown、TXT | [导出预览](docs/assets/zh-export.png) |
| 离线阅读或打印 | 单文件 HTML、浏览器打印 PDF | [离线 HTML](https://github.com/YHonc/Gemini-Ultimate/raw/refs/heads/main/docs/evidence/sample-html.html) · [PDF](docs/evidence/sample-pdf.pdf) |
| 分析对话记录或整理电子表格 | JSON、CSV | [格式与限制](docs/功能与维护.md#搜索导出与隐私) |

<details>
<summary><strong>展开看看导出前可以调整哪些内容</strong></summary>

![导出预览中可以选择文件格式、命名规则和保留内容。](docs/assets/zh-export.png)

批量导出时，只有标题的记录会单独列出并跳过。受访问限制的图片可能保留为链接。重要资料建议先检查预览。

</details>

## 把常用的操作放在顺手的地方

| 功能 | 可以怎么用 |
| --- | --- |
| **对话目录** | 按提问、回答或标题浏览。收藏一句话，下次从收藏回到原文 |
| **工作台** | 15 个模块自由排序、折叠或隐藏。选择停靠、浮动或自动隐藏，保存不同布局 |
| **页面显示** | 点右上角滑杆，选择哪些菜单项直接外显，精简设置，合并重复的复制和划词工具 |
| **提示词库** | 保存带变量的模板。用 `{{主题}}` 留空，用 `{{语言\|中文}}` 设默认值，插入后由你确认发送 |
| **模型和用量** | 为不同对话记住模型与思考等级。查看官方时段和每周余量、重置时刻及本机记录的回答耗时 |
| **阅读与外观** | 独立调节回答和输入框宽度，选择深色、OLED 或自定义配色。开启阅读位置恢复，生成时也能往上翻 |

> **额度怎么看**　点输入框下方的刷新图标，打开 Gemini 官方用量页。扩展按网页已用百分比计算剩余量并标注快照时间。到达重置时间后需要重新读取。剩余比例无法换算成消息条数，标有「约」的 Token 来自可见文本估算。

## 安装

1. [下载扩展 ZIP](https://github.com/YHonc/Gemini-Ultimate/releases/download/v1.2.0/Gemini-Ultimate-1.2.0-Edge.zip)，解压到准备长期保留的文件夹。**Edge 和 Chrome 使用同一个包**。
2. 在地址栏打开 `edge://extensions` 或 `chrome://extensions`，开启 **开发人员模式**。
3. 点击 **加载解压缩的扩展**，选择直接包含 `manifest.json` 的文件夹。如果安装包下载不畅，也可以[下载仓库快照](https://github.com/YHonc/Gemini-Ultimate/archive/refs/tags/v1.2.0.zip)，解压后选择其中的 [`dist/`](dist/)。
4. 打开或刷新 [Gemini](https://gemini.google.com/app)，按 <kbd>Alt</kbd> + <kbd>U</kbd> 打开工作台。

**更新**　先[备份资料](docs/使用手册.md#数据与备份)，再把新版本解压到原安装目录。在扩展管理页点「重新加载」，刷新 Gemini。保留原目录有助于沿用原来的扩展身份和本机数据。

| 快捷键 | 用途 | 快捷键 | 用途 |
| --- | --- | --- | --- |
| `Alt + U` | 开关工作台 | `Alt + K` | 历史搜索 |
| `Alt + O` | 对话目录 | `Alt + P` | 提示词库 |
| `Alt + R` | 沉浸阅读 | `Alt + E` | 导出预览 |

支持简体中文、繁體中文和 English。快捷键与浏览器冲突时，可在「完整设置 → 快捷键」中重新录入。

## 长对话实测

快速滚动时，扩展暂停逐条检查消息是否进入视口。停下后再补齐附近的统计栏，原始问答留在页面里，方便选中、编辑和导出。

| 隔离 Edge 测试，3 次中位数 | 1.1.0 | 1.2.0 | 无扩展 |
| --- | ---: | ---: | ---: |
| 320 轮快速往返 ↑ | 88.52 FPS | **143.97 FPS** | 166.16 FPS |
| 1,000 轮快速往返 ↑ | 29.88 FPS | **104.35 FPS** | 151.08 FPS |
| 320 轮测试页面就绪 ↓ | 857 ms | **558 ms** | 510 ms |
| 100 轮静置页面私有内存 ↓ | 87.77 MiB | **86.84 MiB** | 59.38 MiB |

每轮重内容样本都有两处公式、一张表和一段代码。FPS 按浏览器动画帧回调计算。静置内存仍比无扩展高 27.46 MiB，流式追加和连续改宽的帧率低于 1.1.0。只需要阅读工具时，可以切换到「轻量阅读」。

**1.2.0 已知问题**　极长对话刚展开停靠工作台时立即点击搜索结果，重新排版可能让落点偏移。等一秒再点，或使用浮动工作台。

[完整对照与测试条件](docs/验收与性能.md) · [千轮内容完整性](docs/evidence/long-integrity.json) · [滚轮事件原始数据](docs/evidence/wheel.json)

## 数据留在哪里

扩展只在 `gemini.google.com` 的顶层页面运行。[清单](src/manifest.json)声明的扩展权限只有 `storage`。设置、分类和索引保存在当前浏览器配置中，扩展没有自己的云端服务。

默认会收录已加载的对话正文。共用电脑时，可到「数据与隐私」改为手动收录。草稿和输入历史默认关闭。备份文件包含明文内容，请妥善保管。

<details>
<summary><strong>开发者入口 · 从源码构建与复核</strong></summary>

使用 Node.js 22 或更高版本，在仓库根目录执行以下命令。

```sh
npm ci
npm run build
npm test
npm run evidence:check
```

- `npm run edge` 在独立 Edge 配置里运行合成页面回归。
- `node tests/showcase.mjs` 离线重拍本页示例，图片写入 `test-results/`。
- `npm run pack` 构建可安装的 ZIP 并生成 SHA-256 校验文件。

[页面适配](src/content/adapter.js) · [渲染策略](src/content/performance.js) · [本机检索](src/worker/search.js) · [导出实现](src/export/) · [开发手册](docs/功能与维护.md)

</details>

---

独立开发的浏览器扩展，与 Google 无隶属关系。遇到问题欢迎[提交 Issue](https://github.com/YHonc/Gemini-Ultimate/issues/new)，请附浏览器版本和复现步骤，并隐去对话、账号等私人信息。
