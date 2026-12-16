<h1 align="center">
  <img src="docs/assets/cover-zh.svg" width="100%" alt="Gemini Ultimate · 对话目录、全文搜索和文档导出">
</h1>

<p align="center">
  <a href="https://github.com/YHonc/Gemini-Ultimate/releases/download/v1.2.0/Gemini-Ultimate-1.2.0-Edge.zip"><strong>下载 v1.2.0</strong></a>　·　
  <a href="#安装">安装步骤</a>　·　
  <a href="README.en.md">English</a><br>
  <a href="docs/使用手册.md">使用手册</a>　·　
  <a href="docs/验收与性能.md">性能实测</a>　·　
  <a href="https://github.com/YHonc/Gemini-Ultimate/issues">反馈问题</a>
</p>

Gemini Ultimate 是一款用于 Edge 和 Chrome 的 Gemini 网页扩展。你可以把同一门课的对话收进一个文件夹，按原话搜索，再把带公式和代码的回答导出成 Word 或 Markdown。无需 API 密钥。

下图右边的目录里有六个问题。聊到最后，想再看第二个问题是怎么答的，点 **02** 就行。

![在 Edge 里讨论二分查找。左侧按文件夹整理对话，右侧目录列出六个问题。](docs/assets/zh-workspace.png)

## 安装

1. [下载安装包](https://github.com/YHonc/Gemini-Ultimate/releases/download/v1.2.0/Gemini-Ultimate-1.2.0-Edge.zip)，解压到固定的文件夹。Edge 和 Chrome 共用这个包。
2. 在地址栏输入 `edge://extensions` 或 `chrome://extensions`，打开「开发人员模式」。
3. 点「加载解压缩的扩展」，选中直接包含 `manifest.json` 的文件夹。
4. 刷新 [Gemini](https://gemini.google.com/app)，按 <kbd>Alt+U</kbd> 打开工作台。再按一次就能收起来。

如果下载的是[整个仓库](https://github.com/YHonc/Gemini-Ultimate/archive/refs/tags/v1.2.0.zip)，第 3 步选解压后的 [`dist`](dist/) 文件夹。

**更新时请沿用原目录。** 换个位置安装，浏览器可能会把它当成另一个扩展。先[备份设置和对话](docs/使用手册.md#数据与备份)，再用新版覆盖原文件，在扩展管理页点「重新加载」，刷新 Gemini。

## 搜索以前的对话

上图的对话叫「二分查找与边界条件」。就算忘了标题，按 <kbd>Alt+K</kbd> 搜「重复元素」也能找到它。第一条提问里就有这四个字。点一下搜索结果，就能回到那段代码和前后的解释。

<details>
<summary>长对话示例 · 第 847 轮</summary>

在这段 1,000 轮的测试对话里，搜「重复元素」会跳到第 847 轮。

![在 2,000 条示例消息中搜索“重复元素”，跳到第 847 轮。](docs/assets/zh-search.png)

[复现这次搜索](tests/showcase.mjs) · [检查 2,000 条消息是否完整导出](docs/evidence/long-integrity.json)

</details>

输入关键词时，扩展只查本机保存的标题和正文。你可以按文件夹、标签、日期或模型筛选，也可以只看带表格、代码或公式的对话。

要找在手机上聊过、电脑上还没打开的对话，点 **搜索 Gemini 账号**。这时扩展才会把关键词交给 Gemini 搜索。

如果列表里只有最近几条，展开左侧栏，点 **补齐标题**。扩展会往下翻，收录 Gemini 加载出来的标题，再回到原位。标着「仅标题」的对话，要打开并加载正文后才能搜到具体内容。

> 在 1.2.0 里，展开右侧工作台时，长对话会重新排版。如果点完搜索结果又跳到了别处，等一秒再点一次，或把工作台设为浮动。

## 复制和导出

把鼠标移到代码块上，就能复制或下载整个函数。

要是对「找到 3 之后，继续向左找」这句解释还有疑问，选中它，点「引用」，原文就会出现在输入框里。也可以先收藏，留着下次接着看。

按 <kbd>Alt+E</kbd> 打开导出预览，选好格式，再勾选要保留的提问、时间、图片、链接和代码。导出整个文件夹时，可以把每段对话单独存成一个文件，再打包成 ZIP。

[看 Word 样例](https://github.com/YHonc/Gemini-Ultimate/raw/refs/heads/main/docs/evidence/sample-docx.docx) · [看 PDF](docs/evidence/sample-pdf.pdf) · [下载离线 HTML](https://github.com/YHonc/Gemini-Ultimate/raw/refs/heads/main/docs/evidence/sample-html.html)

<details>
<summary>公式、表格和图片会怎么保存？</summary>

- 单击公式复制 LaTeX，右键可选 MathML 等格式。导出 Word 时，能转换的公式可以继续编辑，其余保留为可读文本。
- 鼠标移到表格上，可以复制到 Excel，或另存为 CSV。代码块可以显示行号、自动换行或单独下载。
- 离线 HTML 会嵌入浏览器允许读取的图片。受限图片可能只保留链接。PDF 通过浏览器打印窗口保存。
- 也支持 TXT 和 JSON。批量导出会列出并跳过「仅标题」的记录。

![导出预览，左侧是文档，右侧可选文件格式、文件名和要保留的内容。](docs/assets/zh-export.png)

[各格式支持的内容](docs/功能与维护.md#搜索导出与隐私)

</details>

## 快捷键

| 按键 | 用法 |
| --- | --- |
| <kbd>Alt+U</kbd> | 打开或收起工作台 |
| <kbd>Alt+K</kbd> | 搜索历史对话 |
| <kbd>Alt+O</kbd> | 打开目录，按提问、回答或小标题跳转 |
| <kbd>Alt+R</kbd> | 进入沉浸阅读，暂时收起两边的工具 |
| <kbd>Alt+P</kbd> | 打开提示词库 |
| <kbd>Alt+E</kbd> | 预览导出文件 |

常用的提问可以存成模板。比如 `用{{语言|中文}}解释{{主题}}，再举一个例子。` 下次按 <kbd>Alt+P</kbd>，只填「二分查找」就行。语言默认是中文，发出去之前还能改。

<details>
<summary>调整界面、模型和额度显示</summary>

点右上角的滑杆，可以把常用操作从菜单移到页面上，合并重复的复制和划词按钮。工作台可以停靠在一侧，也可以浮动或自动隐藏。15 个模块里，常用的拖到前面，不用的折叠或隐藏，排好后可以保存布局。

回答和输入框可以分开调宽度。晚上阅读时可以换成深色或 OLED 主题。打开「返回对话时恢复阅读位置」，下次就能接着读。

在「模型与额度」里，可以为每段对话单独指定模型和思考等级。点输入框下方的刷新图标，打开 Gemini 用量页，更新当前时段和本周的剩余比例。旁边会标明读取时间，额度重置后要再刷新一次。剩余比例不能换算成消息条数。回答下方的耗时由本机记录，带「约」的 Token 数按可见文字估算。

界面支持简体中文、繁体中文和英文。快捷键有冲突时，可以在「完整设置 → 快捷键」里改。更多选项见[使用手册](docs/使用手册.md)。

</details>

## 本机数据

文件夹、收藏和搜索索引都在当前浏览器里，扩展没有自己的云端服务。默认会自动收录已加载的正文。共用电脑时，可以在「数据与隐私」中关闭「自动收录已加载的正文」，需要时再手动收录。

草稿和输入历史默认关闭。备份文件可能包含完整对话，保存时没有加密。扩展只在 `gemini.google.com` 的顶层页面运行，[清单](src/manifest.json)中的扩展权限只有 `storage`。

<details>
<summary><strong>长对话滚动实测</strong></summary>

在很长的对话里，快速滚动时会暂停逐条检查消息的位置，停下后再显示附近的统计栏。正文一直留在页面里，仍然能选中、编辑和导出。

| 同一台电脑上的 Edge 测试 | 1.1.0 | 1.2.0 | 无扩展 |
| --- | ---: | ---: | ---: |
| 320 轮快速滚动 | 88.52 FPS | 143.97 FPS | 166.16 FPS |
| 1,000 轮快速滚动 | 29.88 FPS | 104.35 FPS | 151.08 FPS |
| 320 轮页面就绪 | 857 ms | 558 ms | 510 ms |
| 100 轮静置后页面私有内存 | 87.77 MiB | 86.84 MiB | 59.38 MiB |

每组在独立环境中跑三次，取中位数。每轮示例问答含两处公式、一张表和一段代码。FPS 按浏览器动画帧回调计算。

1.2.0 快速滚动时比旧版流畅，内存变化很小。静置后比无扩展多用 27.46 MiB。模拟流式回答和连续调整窗口宽度时，帧率低于旧版。只用阅读工具时，可以在设置里切到「轻量阅读」。

[完整测试报告](docs/验收与性能.md) · [滚轮测试数据](docs/evidence/wheel.json)

</details>

<details>
<summary><strong>从源码构建</strong></summary>

使用 Node.js 22 或更高版本，在仓库根目录运行以下命令。

```sh
npm ci
npm run build
npm test
npm run evidence:check
```

`npm run edge` 在独立 Edge 环境里跑回归测试。`node tests/showcase.mjs` 用示例对话重拍截图，结果在 `test-results/`。`npm run pack` 生成安装包和 SHA-256 校验文件。

[页面适配](src/content/adapter.js) · [长对话渲染](src/content/performance.js) · [本机搜索](src/worker/search.js) · [导出](src/export/) · [开发手册](docs/功能与维护.md)

</details>

---

Gemini Ultimate 是独立开发的浏览器扩展，与 Google 无隶属关系。[提交问题](https://github.com/YHonc/Gemini-Ultimate/issues/new)时请写明浏览器版本和复现步骤，截图里记得遮住账号和私人对话。
