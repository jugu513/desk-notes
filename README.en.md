# NoteStick

Sticky notes on your Windows desktop. Portable exe, no installer. Each note is a small desktop window backed by a plain Markdown file on your machine; works offline.

[中文](README.md) · [Releases](https://github.com/jugu513/desk-notes/releases)

![Manager](docs/screenshots/01-manager.png)

## Download

| Version | File | How |
|---|---|---|
| Latest | [NoteStick_0.1.0_win64_portable.zip](https://github.com/jugu513/desk-notes/releases/latest/download/NoteStick_0.1.0_win64_portable.zip) | Unzip, double-click `NoteStick.exe` |

Requires Windows 10 / 11 with WebView2 (built into Windows 11, present on most Windows 10).

## Features

- One borderless, always-on-top, semi-transparent sticker window per note; 7 colors; drag and resize
- Autosave; `Ctrl+E` toggles Markdown preview with task lists
- Quick capture: `Ctrl+Alt+Q` opens a small box; `Enter` saves it as a new note, `Shift+Enter` adds a line, `Esc` closes
- Closing a note hides it; tray menu and global hotkeys bring it back
- Drag a note to the left / right screen edge to collapse it into a strip
- History: the previous content is snapshotted on every save, up to 10 per note, restorable from the note menu
- External edits: when another editor changes the `.md`, open notes sync automatically within about 2 seconds
- Manager window: full-text search, tags, sorting, show / hide / delete
- Reminders with Windows notifications; schedule grouped by today / next 7 days
- Month calendar of notes, reminders and countdowns; create a note on any day
- Day countdowns (count down or count up), optional yearly repeat, pinnable to the desktop
- AI enhancement (AI 智能增强): note menu → "AI 智能增强" takes an instruction (or the quick "总结要点" / "提取待办" buttons), drafts a DSL action plan, gets it reviewed/approved, and runs it only after you confirm — append, replace, tags, color, pin, reminder, create or delete notes. Three modes: fast (one pass), standard (generate + one review, default), precise (multiple review rounds until approved). Built-in free model (iFlytek Spark lite) shared with Beifeng Reader and WeRead Personal; bring your own base URL, model and key in Settings → AI 智能增强. Only the note's text is sent; text-only, no images
- Templates, paste images, word count
- App lock, zip export / import, import existing `.md` files or folders, daily backups
- Light / dark / system theme

## How to use

1. Unzip and run `NoteStick.exe`. First run creates desktop / Start Menu shortcuts and a welcome note.
2. Type; it saves itself. Buttons on the note: preview, pin, menu, hide.
3. The menu changes color, opacity, font size, reminder, tags, file name and delete (to Recycle Bin).
4. Tray: double-click shows all notes; right-click for new, manager, schedule, calendar, countdowns, settings, quit.
5. Default hotkeys: `Ctrl+Alt+N` new note, `Ctrl+Alt+Q` quick capture, `Ctrl+Alt+H` show / hide all, `Ctrl+Alt+M` manager.

## Data

Default folder: `C:\Users\<user>\AppData\Roaming\便签贴\` — `notes\*.md`, `notes\.history\`, `images\`, `meta.json`, `settings.json`, `countdowns.json`, `backups\`, `logs\`. Notes stay on your machine and work offline. Network is used only by "check for updates" on the About page and by "AI 智能增强", which sends the current note's text to the AI endpoint (built-in Spark by default, or your own base URL / model / key in Settings → AI 智能增强). Only text is sent, no images; the key stays in local `settings.json` and is stripped from backups. Change the folder in Settings → Data; export / import zip in the same tab.

## Known limits

- App lock only covers the app UI. The `.md` files are not encrypted.
- Windows only for now.

## Tip jar

If it helps, you can buy me a milk tea.

<img src="assets/support-wechat.png" alt="WeChat QR" width="220"> <img src="assets/support-alipay.jpg" alt="Alipay QR" width="220">

## License

MIT
