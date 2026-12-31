# 便签贴

贴在桌面上的便签，Windows 绿色 exe，解压双击就能用，不用安装。每张便签是一个桌面小窗，内容存成本机 `.md` 文件，断网也能写。

[English](README.en.md) · [Releases](https://github.com/jugu513/desk-notes/releases)

![便签贴管理窗口](docs/screenshots/01-manager.png)

## 下载

| 版本 | 文件 | 怎么用 |
|---|---|---|
| 最新版 | [NoteStick_0.1.0_win64_portable.zip](https://github.com/jugu513/desk-notes/releases/latest/download/NoteStick_0.1.0_win64_portable.zip) | 解压，双击 `NoteStick.exe` |

系统要求：Windows 10 / 11。Win11 自带 WebView2，Win10 多数已有；缺失时会提示安装。

下载的 zip 带 Windows 下载标记时，右键 zip → 属性 → 解除锁定，再解压；首次运行若提示未知发布者，点「更多信息 → 仍要运行」。

## 功能

- 每张便签一个桌面窗口：无边框、置顶、半透明、圆角，7 种贴纸色，可拖动缩放
- 直接输入，自动保存；`Ctrl+E` 切换 Markdown 预览，支持任务列表
- 快速记录：`Ctrl+Alt+Q` 弹出小窗，写完按 `Enter` 直接存成一张新便签，`Shift+Enter` 换行，`Esc` 关闭
- 关闭窗口只是隐藏，托盘菜单和全局热键随时新建
- 便签拖到屏幕左右边缘自动收起成细条，鼠标移入展开
- 历史版本：每次保存前自动留一份旧内容，最多 10 份，便签菜单里可回看并恢复
- 外部编辑同步：别的编辑器改了 `.md`，开着的便签窗口会自动读到新内容
- 管理窗口：全文搜索、标签筛选、排序、批量显示 / 隐藏 / 删除
- 提醒：给便签设时间，到点弹 Windows 系统通知；日程页按今日 / 未来 7 天归拢
- 日历：按月看便签、提醒和倒计时，点某天直接新建便签
- 倒计时：倒数或正数天数，可设每年重复（生日、纪念日），可以贴一张卡片到桌面
- AI 智能增强：便签菜单 →「AI 智能增强」，输入指令（或点「总结要点」「提取待办」）→ 生成 DSL 操作计划 → 复核授权 → 你确认后执行，可追加、替换、设标签、换颜色、置顶、提醒、新建或删除便签。三档模式：快速（一轮完成）、标准（生成后复核一轮，默认）、精准（多轮复核直到通过）。默认用内置免费模型（讯飞星火 lite），和北风、微信读书个人版共用同一套配置，不用填密钥；也可在 设置 → AI 智能增强 换成自己的接口地址、模型和密钥。只把文字发给 AI（纯文本，不读图片）
- 模板（会议纪要 / 待办 / 购物清单 / 周计划）、粘贴图片、字数统计
- 应用锁、导出 / 导入 zip、导入已有 `.md` 文件或文件夹、每日自动备份
- 主题：浅色 / 深色 / 跟随系统

| 日历 | 倒计时 |
|---|---|
| ![日历](docs/screenshots/02-calendar.png) | ![倒计时](docs/screenshots/03-countdown.png) |

| 便签预览 | 便签菜单 |
|---|---|
| ![便签预览](docs/screenshots/06-note-preview.png) | ![便签菜单](docs/screenshots/07-note-menu.png) |

| 设置 | 深色主题 |
|---|---|
| ![设置](docs/screenshots/08-settings.png) | ![深色主题](docs/screenshots/04-dark.png) |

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
  backups\          每日自动备份 zip，保留最近 10 份
  logs\             启动日志
```

- 数据和便签只在本机，断网也能写。会联网的只有：关于页点「检查更新」请求 GitHub Releases API；用「AI 智能增强」时把当前便签的文字发给 AI 接口（默认内置星火，可在 设置 → AI 智能增强 换成自己的接口地址、模型和密钥）。只发纯文本，不读图片。
- AI 智能增强密钥只存在本机 `settings.json`，每日备份里会去掉密钥。
- 设置 → 数据 可以改数据文件夹；把文件夹放进网盘就是同步。
- 设置 → 数据 可以立即备份、清理旧备份、清理 WebView 缓存、导出全部、导入 zip / `.md` / 文件夹。
- 设置 → 数据 → 卸载便签贴：删除快捷方式和程序本体，然后询问是否同时删除便签数据。选「保留数据」时，`.md` 文件还在原处。

## 已知限制

- 应用锁只遮住程序界面，`.md` 文件本身不加密，用别的编辑器仍能打开。
- 外部编辑器改 `.md` 后，开着的便签窗口大约 2 秒内自动同步；正在便签里编辑时以程序保存为准，会提示外部被改过。
- 目前只做 Windows。界面和 Rust 代码是跨平台的，但窗口、托盘、快捷方式、通知只在 Windows 上验证过。
- 提醒依赖 Windows 系统通知，系统里关掉通知就不会弹。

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
