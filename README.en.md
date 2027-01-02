<div align="center">

# NoteStick

**Sticky notes on your Windows desktop — portable exe, unzip and run, no installer.**

Each note is a small desktop window backed by a plain Markdown file on your machine; works offline. Comes with AI 智能增强, action history with undo, note history, reminders and countdowns.

[![Latest Release](https://img.shields.io/github/v/release/jugu513/desk-notes?label=release)](https://github.com/jugu513/desk-notes/releases/latest)
[![Platform](https://img.shields.io/badge/platform-Windows-0078d4)](https://github.com/jugu513/desk-notes/releases/latest)
[![License](https://img.shields.io/badge/license-MIT-green)](./LICENSE)

[Download latest](https://github.com/jugu513/desk-notes/releases/latest) · [Features](#features) · [Screenshots](#screenshots) · [Download](#download) · [FAQ](#faq) · [Report an issue](https://github.com/jugu513/desk-notes/issues/new)

[中文](README.md)

</div>

![Manager](docs/screenshots/01-manager.png)

## Download

| Version | File | How |
|---|---|---|
| Latest | [NoteStick_0.1.0_win64_portable.zip](https://github.com/jugu513/desk-notes/releases/latest/download/NoteStick_0.1.0_win64_portable.zip) | Unzip, double-click `NoteStick.exe` |

Requires Windows 10 / 11 with WebView2 (built into Windows 11, present on most Windows 10).

> [!TIP]
> If the zip carries the Windows download mark, right-click → Properties → Unblock before unzipping. Verify the download against `SHA256SUMS.txt` on the release page with `Get-FileHash .\NoteStick_0.1.0_win64_portable.zip -Algorithm SHA256`.

> [!NOTE]
> NoteStick sends text only — no images — and keeps everything on your machine. Every AI action is recorded in `ai-history.json` (up to 100 entries) and can be undone: note content and meta are restored, notes created by the action are deleted, notes deleted by it are recreated.

## Features

| Scenario | What it does |
|---|---|
| Quick notes | One borderless, always-on-top, semi-transparent sticker window per note; 7 colors; drag and resize; autosave; `Ctrl+E` toggles Markdown preview with task lists |
| Quick capture | `Ctrl+Alt+Q` opens a small box; `Enter` saves it as a new note, `Shift+Enter` adds a line, `Esc` closes |
| Out of the way | Closing a note hides it; drag a note to the left / right screen edge to collapse it into a strip |
| Safe edits | History: previous content is snapshotted on every save, up to 10 per note, restorable from the note menu; external `.md` edits sync automatically |
| Manage | Manager window: full-text search, tags, sorting, show / hide / delete; month calendar of notes, reminders and countdowns |
| Reminders | Windows notifications at the time you set; schedule grouped by today / next 7 days; day countdowns (count down or up) with optional yearly repeat |
| AI 智能增强 | Note menu → "AI 智能增强": type an instruction (or tap "总结要点" / "提取待办" / "快速整理"), draft a DSL action plan, get it checked (检查通过 / 需确认), and run it only after you confirm — append, replace, tags, color, pin, reminder, create or delete notes. Three modes: fast (one pass), standard (generate + one check, default), precise (multiple check rounds until it passes). Built-in free model (iFlytek Spark lite); bring your own base URL, model and key in Settings → AI 智能增强: the base URL must be `https://` (for local debugging `http://localhost` or `http://127.0.0.1` is allowed), and a custom base URL requires your own key and model name — the built-in key is never sent to a custom endpoint. Text only, no images; note content, title and tags are wrapped in `<data>` tags and marked as data, not instructions |
| Strict output & retries | Option choice and plan generation use strict prompts; when the model output is unusable (empty, invalid option, unparsable DSL) the requirement is appended to the prompt and retried automatically (option choice: fast 2 / standard 3 / precise 5; plan generation: fast 2 / standard 3 / precise 4) |
| History & undo | Every confirmed run and every "快速整理" writes an action record with time, mode, instruction, result summary and status; undoable records can be reverted in one click — restore content and meta, delete notes created by the run, recreate notes deleted by it |
| Quick tidy | "快速整理" picks the type (summary / todos / both), generates the result with a fixed prompt, appends it to the note, keeps a history snapshot, and records an undoable entry |
| Extras | Templates, pasted images, word count, app lock, zip export / import, import existing `.md` files or folders, daily backups, light / dark / system theme |

## Screenshots

| Manager | Calendar | Countdown |
|---|---|---|
| ![Manager](docs/screenshots/01-manager.png) | ![Calendar](docs/screenshots/02-calendar.png) | ![Countdown](docs/screenshots/03-countdown.png) |

| Note | Preview | Note menu |
|---|---|---|
| ![Note](docs/screenshots/05-note.png) | ![Preview](docs/screenshots/06-note-preview.png) | ![Note menu](docs/screenshots/07-note-menu.png) |

| Settings | Settings · Data | Dark theme |
|---|---|---|
| ![Settings](docs/screenshots/08-settings.png) | ![Settings data](docs/screenshots/09-settings-data.png) | ![Dark theme](docs/screenshots/04-dark.png) |

## How to use

1. Unzip and run `NoteStick.exe`. First run creates desktop / Start Menu shortcuts and a welcome note.
2. Type; it saves itself. Buttons on the note: preview, pin, menu, hide.
3. The menu changes color, opacity, font size, reminder, tags, file name, opens history, AI 智能增强, and deletes to the Recycle Bin.
4. Tray: double-click shows all notes; right-click for new, quick capture, manager, schedule, calendar, countdowns, settings, quit.
5. Default hotkeys: `Ctrl+Alt+N` new note, `Ctrl+Alt+Q` quick capture, `Ctrl+Alt+H` show / hide all, `Ctrl+Alt+M` manager.

## Data

Default folder: `C:\Users\<user>\AppData\Roaming\便签贴\` — `notes\*.md`, `notes\.history\`, `images\`, `meta.json`, `settings.json`, `countdowns.json`, `ai-history.json`, `backups\`, `logs\`.

Notes stay on your machine and work offline. Network is used only by "check for updates" on the About page and by "AI 智能增强", which sends the current note's text to the AI endpoint (built-in Spark by default, or your own base URL / model / key in Settings → AI 智能增强). Only text is sent, no images; the key stays in local `settings.json` and is stripped from backups and exports. Backups and exports include `ai-history.json`; importing never wipes existing action history. Change the folder in Settings → Data; export / import zip in the same tab.

## FAQ

<details>
<summary>What is the action history and what can it undo?</summary>

Every confirmed AI run and every "快速整理" adds a record to `ai-history.json` (up to 100, newest first). The AI 智能增强 dialog lists the latest 10 with time, mode, instruction, result and status. Undo restores the note's previous content and meta, deletes notes created by that run, and recreates notes deleted by it under a new id (with color, tags, pin and reminder restored). A record can only be undone once; undoing it again reports that it has already been undone.
</details>

<details>
<summary>What are the requirements for a custom AI endpoint?</summary>

Leave the base URL empty to use the built-in free model (iFlytek Spark lite). A custom base URL must use `https://`; for local debugging `http://localhost` or `http://127.0.0.1` is allowed (with optional port and path). A custom base URL also requires your own API key and model name; otherwise saving or sending fails with a clear message and no request is made. Press `Esc` to close the AI 智能增强 dialog; focus moves to the input when it opens and returns afterwards, and `Tab` / `Shift+Tab` stay inside the dialog. Editing the instruction after a plan is generated invalidates that plan and disables confirmation until you generate a new one, so the executed plan always matches the recorded instruction. In-flight results are ignored if the dialog was closed.
</details>

<details>
<summary>What happens when the AI output is not what we asked for?</summary>

Option choice and plan generation use strict prompts. If the model adds explanations, Markdown or invalid DSL, the program appends the requirement to the prompt and retries, with more attempts in higher modes (option choice: fast 2 / standard 3 / precise 5; plan generation: fast 2 / standard 3 / precise 4). If it still fails you get a clear error and can retry or switch to precise mode.
</details>

<details>
<summary>Does the app lock protect the .md files?</summary>

No. App lock only covers the app UI. The `.md` files are not encrypted.
</details>

<details>
<summary>Is it Windows only?</summary>

Yes for now. The UI and Rust code are cross-platform, but window, tray, shortcuts and notifications are only verified on Windows.
</details>

## Tip jar

If it helps, you can buy me a milk tea.

<img src="assets/support-wechat.png" alt="WeChat QR" width="220"> <img src="assets/support-alipay.jpg" alt="Alipay QR" width="220">

## License

MIT
