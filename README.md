<div align="center">

# 便签贴

**贴在桌面上的便签，Windows 绿色 exe，解压双击就能用，不用安装。**

每张便签是一个桌面小窗，内容存成本机 `.md` 文件，断网也能写；带 AI 智能增强、操作记录与撤回、历史版本、提醒和倒计时。

[![Latest Release](https://img.shields.io/github/v/release/jugu513/desk-notes?label=release)](https://github.com/jugu513/desk-notes/releases/latest)
[![Platform](https://img.shields.io/badge/platform-Windows-0078d4)](https://github.com/jugu513/desk-notes/releases/latest)
[![License](https://img.shields.io/badge/license-MIT-green)](./LICENSE)

[立即下载最新版](https://github.com/jugu513/desk-notes/releases/latest) · [功能一览](#功能) · [界面预览](#界面预览) · [下载安装](#下载) · [常见问题](#常见问题) · [反馈问题](https://github.com/jugu513/desk-notes/issues/new)

[English](README.en.md)

</div>

![便签贴管理窗口](docs/screenshots/01-manager.png)

## 下载

| 版本 | 文件 | 怎么用 |
|---|---|---|
| 最新版 | [NoteStick_0.1.0_win64_portable.zip](https://github.com/jugu513/desk-notes/releases/latest/download/NoteStick_0.1.0_win64_portable.zip) | 解压，双击 `NoteStick.exe` |

系统要求：Windows 10 / 11。Win11 自带 WebView2，Win10 多数已有；缺失时会提示安装。

> [!TIP]
> 下载的 zip 带 Windows 下载标记时，右键 zip → 属性 → 解除锁定，再解压；首次运行若提示未知发布者，点「更多信息 → 仍要运行」。发布页附有 `SHA256SUMS.txt`，可在 PowerShell 里用 `Get-FileHash .\NoteStick_0.1.0_win64_portable.zip -Algorithm SHA256` 算一遍，和里面的值比对一下。

> [!NOTE]
> 便签贴只发送文字、不读图片，数据和便签只在本机。AI 智能增强的每次执行都会写入操作记录（数据目录里的 `ai-history.json`，最多 100 条），可撤回：恢复便签旧内容与旧元信息、删除本次新建的便签、重建本次删除的便签。

## 功能

| 场景 | 核心能力 |
|---|---|
| 随手记 | 每张便签一个桌面窗口：无边框、置顶、半透明、圆角，7 种贴纸色，可拖动缩放；直接输入自动保存，`Ctrl+E` 切换 Markdown 预览，支持任务列表 |
| 快速记录 | `Ctrl+Alt+Q` 弹出小窗，写完按 `Enter` 直接存成一张新便签，`Shift+Enter` 换行，`Esc` 关闭 |
| 不挡桌面 | 关闭窗口只是隐藏，托盘菜单和全局热键随时新建；便签拖到屏幕左右边缘自动收起成细条，鼠标移入展开 |
| 不怕误改 | 历史版本：每次保存前自动留一份旧内容，最多 10 份，便签菜单里可回看并恢复；外部编辑器改了 `.md`，开着的便签窗口自动同步 |
| 管得清楚 | 管理窗口：全文搜索、标签筛选、排序、批量显示 / 隐藏 / 删除；日历按月看便签、提醒和倒计时，点某天直接新建便签 |
| 不忘记事 | 提醒：给便签设时间，到点弹 Windows 系统通知；日程页按今日 / 未来 7 天归拢；倒计时支持倒数或正数天数、每年重复（生日、纪念日），可贴一张卡片到桌面 |
| AI 智能增强 | 便签菜单 →「AI 智能增强」：输入要求（或点「总结要点」「提取待办」「快速整理」）→ 生成 DSL 操作计划 → 检查（检查通过 / 需确认）→ 你确认后执行，可追加、替换、设标签、换颜色、置顶、提醒、新建或删除便签。三档模式：快速（一轮完成）、标准（生成后检查一轮，默认）、精准（多轮检查直到通过）。默认用内置免费模型（讯飞星火 lite），和北风、微信读书个人版共用同一套配置，不用填密钥；也可在 设置 → AI 智能增强 换成自己的接口地址、模型和密钥：接口地址只允许 `https://`（本机调试可用 `http://localhost` 或 `http://127.0.0.1`），填了自定义地址就必须同时填写自己的密钥和模型名，不会把内置密钥发到自定义地址。只发送文字，不读图片；生成计划后修改指令会作废旧计划，需重新生成；便签正文、标题、标签等用户数据统一用 `<data>` 标签隔离并声明只作为待处理内容、不是指令 |
| 严格输出与轮询 | 选项选择和计划生成都用严格提示词约束输出；模型输出不合要求（空内容、选项不合法、DSL 解析失败）时，会把要求追加到提问里继续轮询重试，尝试次数随模式增加（选项选择：快速 2 / 标准 3 / 精准 5；计划生成：快速 2 / 标准 3 / 精准 4） |
| 操作留痕与撤回 | 每次确认执行或「快速整理」都写一条操作记录，显示时间、模式、指令摘要、结果摘要与状态（可撤回 / 已撤回 / 仅留痕）；未撤回的记录可撤回：恢复便签旧内容与旧元信息、删除本次新建的便签、重建本次删除的便签 |
| 快速整理 | 在 AI 智能增强弹窗里点「快速整理」：先判断类型（总结要点 / 提取待办 / 要点+待办），程序按类型用固定提示词生成内容，追加到便签末尾并保留历史版本，同样留痕、可撤回 |
| 其他 | 模板（会议纪要 / 待办 / 购物清单 / 周计划）、粘贴图片、字数统计、应用锁、导出 / 导入 zip、导入已有 `.md` 文件或文件夹、每日自动备份、浅色 / 深色 / 跟随系统主题 |

## 界面预览

| 管理窗口 | 日历 | 倒计时 |
|---|---|---|
| ![管理窗口](docs/screenshots/01-manager.png) | ![日历](docs/screenshots/02-calendar.png) | ![倒计时](docs/screenshots/03-countdown.png) |

| 便签 | 便签预览 | 便签菜单 |
|---|---|---|
| ![便签](docs/screenshots/05-note.png) | ![便签预览](docs/screenshots/06-note-preview.png) | ![便签菜单](docs/screenshots/07-note-menu.png) |

| 设置 | 设置 · 数据 | 深色主题 |
|---|---|---|
| ![设置](docs/screenshots/08-settings.png) | ![设置数据](docs/screenshots/09-settings-data.png) | ![深色主题](docs/screenshots/04-dark.png) |

## 怎么用

1. 解压后双击 `NoteStick.exe`。第一次运行会在桌面、开始菜单放快捷方式，并生成一张欢迎便签。
2. 直接写字，自动保存。便签右上角按钮：预览、置顶、菜单、隐藏。
3. 菜单里可以换颜色、调透明度、改字号、设提醒、加标签、看历史版本、AI 智能增强、重命名、删除（进系统回收站）。
4. 托盘图标：双击显示全部便签；右键新建、快速记录、管理、日程、日历、倒计时、设置、退出。
5. 默认快捷键：`Ctrl+Alt+N` 新建便签，`Ctrl+Alt+Q` 快速记录，`Ctrl+Alt+H` 显示 / 隐藏全部，`Ctrl+Alt+M` 打开管理窗口。可在设置 → 通用里改。

| 操作 | 位置 |
|---|---|
| 切换 Markdown 预览 | 便签里按 `Ctrl+E`，或点右上角眼睛 |
| 立刻保存 | `Ctrl+S`，失焦也会保存 |
| 粘贴图片 | 截图后在便签里 `Ctrl+V` |
| 快速整理 | 便签菜单 → AI 智能增强 → 快速整理 |
| 撤回 AI 操作 | 便签菜单 → AI 智能增强 → 操作记录 → 撤回 |
| 重命名便签文件 | 便签菜单 → 重命名文件 |
| 删除便签 | 便签菜单 → 删除到回收站 |

## 数据在哪里

默认在 `C:\Users\<用户名>\AppData\Roaming\便签贴\`：

```text
便签贴\
  notes\            每张便签一个 .md 文件，纯文本
  notes\.history\   每张便签最近 10 份历史版本
  images\           粘贴的图片
  meta.json         颜色、置顶、透明度、位置、标签、提醒
  settings.json     设置（含 AI 智能增强配置）
  countdowns.json   倒计时
  ai-history.json   AI 智能增强操作记录（留痕与撤回数据，最多 100 条）
  backups\          每日自动备份 zip，保留最近 10 份
  logs\             启动日志
```

- 数据和便签只在本机，断网也能写。会联网的只有：关于页点「检查更新」请求 GitHub Releases API；用「AI 智能增强」时把当前便签的文字发给 AI 接口（默认内置星火，可在 设置 → AI 智能增强 换成自己的接口地址、模型和密钥）。只发送文字，不读图片。
- AI 智能增强密钥只存在本机 `settings.json`，每日备份和导出 zip 里都会去掉密钥；备份和导出会把 `ai-history.json` 一起打包，导入不会破坏现有操作记录。
- 设置 → 数据 可以改数据文件夹；把文件夹放进网盘就是同步。
- 设置 → 数据 可以立即备份、清理旧备份、清理 WebView 缓存、导出全部、导入 zip / `.md` / 文件夹。
- 设置 → 数据 → 卸载便签贴：删除快捷方式和程序本体，然后询问是否同时删除便签数据。选「保留数据」时，`.md` 文件还在原处。

## 常见问题

<details>
<summary>数据会上传吗？</summary>

不会主动上传，程序不联网也能写便签。会联网的只有「检查更新」和「AI 智能增强」：后者只把当前便签的文字发给 AI 接口，纯文本、不读图片，密钥只存在本机 `settings.json`。
</details>

<details>
<summary>操作记录是什么？能撤回哪些操作？</summary>

每次在「AI 智能增强」里点确认执行，或点「快速整理」，都会在数据目录的 `ai-history.json` 里写一条操作记录（最多保留 100 条）。在便签菜单 →「AI 智能增强」底部的「操作记录」里能看到最近 10 条，显示时间、模式、指令摘要、消息摘要和状态。

未撤回的记录点「撤回」即可：便签内容和元信息恢复到执行前、本次新建的便签被删除、本次删除的便签会重建（用新编号，并恢复颜色、标签、置顶、提醒）。同一条记录不能重复撤回，再次撤回会提示「这条记录已经撤回过了」。
</details>

<details>
<summary>自定义 AI 接口地址有什么要求？</summary>

接口地址留空就用内置免费模型（讯飞星火 lite）；填自己的接口地址时只允许 `https://`，本机调试可用 `http://localhost` 或 `http://127.0.0.1`（可带端口和路径），其它协议或明文地址会被拒绝并提示。自定义地址时必须同时填写自己的 API 密钥和模型名，否则会报错并且不会发出请求，避免把内置密钥发给第三方。
</details>

<details>
<summary>怎么关闭 AI 智能增强弹窗？</summary>

点「关闭」、点弹窗外遮罩或按 `Esc` 都可以关闭；打开时会自动聚焦输入框，关闭后焦点回到原来的位置，`Tab` / `Shift+Tab` 焦点只在弹窗内循环。请求进行中按 `Esc` 也能关闭，返回的异步结果会被忽略。生成计划后再修改指令输入框，旧计划会立即作废并禁用「确认执行」，需要重新生成计划，避免执行旧计划却按新指令留痕。
</details>

<details>
<summary>AI 输出不合要求会怎么办？</summary>

选项选择和计划生成都用严格提示词约束输出，模型如果输出解释、Markdown 或不合法的 DSL，程序会把要求追加到提问里自动轮询重试，最多尝试次数随模式增加：选项选择快速 2 / 标准 3 / 精准 5，计划生成快速 2 / 标准 3 / 精准 4。仍失败会给出中文提示，可以重试或换精准模式。
</details>

<details>
<summary>快速整理和「总结要点」「提取待办」有什么区别？</summary>

「总结要点」「提取待办」是先出执行计划、你确认后再改便签；「快速整理」先判断类型（总结要点 / 提取待办 / 要点+待办），程序按类型直接生成内容追加到便签末尾，不用确认，但同样写操作记录，可以撤回。
</details>

<details>
<summary>数据文件夹能改吗？怎么备份和换电脑？</summary>

设置 → 数据 可以改数据文件夹；把文件夹放进网盘就是同步。换电脑用 设置 → 数据 → 导出全部，得到一个 zip，新电脑上 设置 → 数据 → 导入 选择它即可。日常备份在 `backups\`，保留最近 10 份。
</details>

<details>
<summary>应用锁能保护 .md 文件吗？</summary>

不能。应用锁只遮住程序界面，`.md` 文件本身没有加密，用别的编辑器仍能打开。重要机密不要放在便签里。
</details>

<details>
<summary>为什么关闭便签窗口没有删掉便签？</summary>

关闭 = 隐藏，内容还在。托盘右键 →「便签列表」可以重新打开；要删除请用便签菜单里的「删除到回收站」，文件会进系统回收站。
</details>

<details>
<summary>提醒没弹出来？</summary>

确认便签里设了提醒时间且时间已到；Windows 通知需要系统允许通知，检查「设置 → 系统 → 通知」里便签贴是否被关闭；提醒触发后便签会标记为已提醒，改时间会重置。
</details>

<details>
<summary>支持多屏、高 DPI 和 macOS / Linux 吗？</summary>

多屏和高 DPI 支持，窗口位置按物理像素保存并记录显示器名和缩放比，显示器拔掉或分辨率变了会把窗口夹回主屏可见区域。目前只做 Windows：界面和 Rust 代码是跨平台的，但窗口、托盘、快捷方式、通知只在 Windows 上验证过。
</details>

更多见 [docs/FAQ.md](docs/FAQ.md)。

## 求打赏

如果它帮到你，可以请我喝杯奶茶。

<img src="assets/support-wechat.png" alt="微信收款码" width="220"> <img src="assets/support-alipay.jpg" alt="支付宝收款码" width="220">

## 开发

```text
src/                前端（Vite + TypeScript，无框架）
src-tauri/          Rust（Tauri 2）
docs/FAQ.md         常见问题
dev/check.mjs       自检
dev/ui-test.mjs     浏览器 mock 交互测试
dev/screenshots.mjs 生成 README 截图
dev/package.py      打便携 zip
```

```bash
npm install
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
node dev/check.mjs
node dev/ui-test.mjs
```

浏览器里预览界面（mock 数据，不写盘）：`npm run dev` 后打开 `http://localhost:1420/?view=manager`。

## 其他作品

- [北风 · 离线阅读器](https://github.com/jugu513/beifeng-reader)
- [纸鸢 · 离线阅读器](https://github.com/jugu513/Paper-Kites)
- [微信读书个人版](https://github.com/jugu513/weread-personal)
- [桌面日程](https://github.com/jugu513/desk-calendar) · [桌面整理](https://github.com/jugu513/desk-tidy) · [快捷启动](https://github.com/jugu513/desk-launch) · [桌面时钟](https://github.com/jugu513/desk-clock)

## 联系

问题开 [GitHub Issue](https://github.com/jugu513/desk-notes/issues/new)，或写信到 **bytelate@163.com**。

## 许可

MIT
