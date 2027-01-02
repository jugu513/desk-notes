import { api, onEvent } from "./api";
import { APP_NAME, APP_VERSION, CHANGELOG, OTHER_WORKS, RELEASES_API, RELEASES_PAGE } from "./config";
import { applyAppTheme, NOTE_COLORS } from "./theme";
import type { DataUsage, Settings } from "./types";
import { $, bindModalDialog, escapeHtml, formatBytes, iconSvg, modalConfirm, modalPrompt, toast } from "./ui";
import { windowReady } from "./win";

type STab = "general" | "appearance" | "ai" | "data" | "about";

export async function mountSettings(root: HTMLElement, label: string): Promise<void> {
  let settings: Settings | null = null;
  let usage: DataUsage | null = null;
  let tab: STab = "general";
  let locked = false;
  let hotkeyErrors: string[] = [];
  let aiMode = "standard";

  root.innerHTML = `
    <div class="app-shell settings-shell">
      <aside class="sidebar">
        <div class="brand"><span class="brand-mark">${iconSvg("gear", 18)}</span><span>设置</span></div>
        <nav class="nav">
          <button class="nav-item" data-tab="general">通用</button>
          <button class="nav-item" data-tab="appearance">外观</button>
          <button class="nav-item" data-tab="ai">AI 智能增强</button>
          <button class="nav-item" data-tab="data">数据</button>
          <button class="nav-item" data-tab="about">关于</button>
        </nav>
        <div class="side-foot"><div class="version-line">${APP_NAME} v${APP_VERSION}</div></div>
      </aside>
      <main class="main"><div class="content" id="content"></div></main>
      <div class="lock-screen hidden">
        <div class="lock-box">
          <div class="lock-title">便签贴已锁定</div>
          <input type="password" class="lock-input" placeholder="输入密码" />
          <button class="btn btn-primary lock-btn">解锁</button>
          <div class="lock-err"></div>
        </div>
      </div>
    </div>`;

  const content = $("#content", root);
  const lockScreen = $(".lock-screen", root);
  const lockInput = $(".lock-input", root) as HTMLInputElement;

  function normalizeAiMode(m: string | undefined): string {
    return m === "fast" || m === "precise" ? m : "standard";
  }

  function validAiBase(base: string): boolean {
    if (base.startsWith("https://")) return true;
    for (const prefix of ["http://localhost", "http://127.0.0.1"]) {
      if (base.startsWith(prefix)) {
        const rest = base.slice(prefix.length);
        if (rest === "" || rest.startsWith(":") || rest.startsWith("/")) return true;
      }
    }
    return false;
  }

  function validateAi(ai: { base_url: string; model: string; api_key: string }): string | null {
    const base = ai.base_url.trim().replace(/\/+$/, "");
    if (base && !validAiBase(base)) {
      return "为了安全，AI 智能增强接口地址请使用 https://（本机调试可用 http://localhost 或 http://127.0.0.1）";
    }
    if (Array.from(ai.model.trim()).length > 60) return "AI 智能增强模型名太长，最多 60 个字符";
    if (Array.from(ai.api_key.trim()).length > 200) return "AI 智能增强密钥太长";
    return null;
  }

  async function load(): Promise<void> {
    const boot = await api.bootstrap();
    settings = boot.settings;
    aiMode = normalizeAiMode(settings.ai?.mode);
    locked = boot.locked;
    if (locked) {
      lockScreen.classList.remove("hidden");
      lockInput.value = "";
      setTimeout(() => lockInput.focus(), 60);
      return;
    }
    lockScreen.classList.add("hidden");
    applyAppTheme(settings.theme);
    hotkeyErrors = await api.getHotkeyErrors();
    usage = await api.dataUsage().catch(() => null);
    render();
  }

  function setTab(t: STab): void {
    tab = t;
    document.querySelectorAll(".nav-item").forEach((el) => el.classList.toggle("active", (el as HTMLElement).dataset.tab === t));
    render();
  }

  let saveQueue: Promise<void> = Promise.resolve();

  function save(patch: Partial<Settings>, message?: string): Promise<void> {
    const run = async (): Promise<void> => {
      if (!settings) return;
      try {
        const saved = await api.saveSettings({ ...settings, ...patch });
        settings = saved;
        applyAppTheme(saved.theme);
        if (message) toast(message);
        render();
      } catch (e) {
        toast(String(e));
      }
    };
    saveQueue = saveQueue.then(run, run);
    return saveQueue;
  }

  function render(): void {
    if (!settings || locked) return;
    document.querySelectorAll(".nav-item").forEach((el) => el.classList.toggle("active", (el as HTMLElement).dataset.tab === tab));
    if (tab === "general") renderGeneral();
    if (tab === "appearance") renderAppearance();
    if (tab === "ai") renderAi();
    if (tab === "data") renderData();
    if (tab === "about") renderAbout();
  }

  function renderGeneral(): void {
    const s = settings!;
    content.innerHTML = `
      <header class="topbar"><div><h1>通用</h1><p class="sub">启动、快捷键和贴边行为</p></div></header>
      <div class="panel">
        <label class="switch-row"><div><b>开机自启</b><span>在「启动」文件夹放快捷方式，不写注册表</span></div>
          <input type="checkbox" id="set-autostart" ${s.autostart ? "checked" : ""} /></label>
        <label class="switch-row"><div><b>贴边收起</b><span>便签拖到屏幕左右边缘时自动收成细条，鼠标移入展开</span></div>
          <input type="checkbox" id="set-dock" ${s.dock_edge ? "checked" : ""} /></label>
      </div>
      <div class="panel">
        <h3>全局热键</h3>
        <p class="panel-sub">例如 <code>Ctrl+Alt+N</code>，需要包含修饰键（Ctrl / Alt / Shift）。</p>
        <div class="form-grid">
          <label>新建便签<input type="text" id="hk-new" value="${escapeHtml(s.hotkey_new)}" /></label>
          <label>快速记录<input type="text" id="hk-quick" value="${escapeHtml(s.hotkey_quick)}" /></label>
          <label>显示 / 隐藏全部<input type="text" id="hk-toggle" value="${escapeHtml(s.hotkey_toggle_all)}" /></label>
          <label>打开管理窗口<input type="text" id="hk-manager" value="${escapeHtml(s.hotkey_manager)}" /></label>
        </div>
        <div class="row-actions"><button class="btn btn-primary" id="save-hotkeys">保存热键</button></div>
        ${hotkeyErrors.length ? `<div class="error-box">${hotkeyErrors.map((e) => `<div>${escapeHtml(e)}</div>`).join("")}</div>` : ""}
      </div>
      <div class="panel">
        <h3>数据</h3>
        <p class="panel-sub">数据目录：<code>${escapeHtml(s.data_dir || usage?.paths.data_dir || "%APPDATA%\\便签贴")}</code></p>
        <div class="row-actions"><button class="btn" data-go="data">打开数据管理</button></div>
      </div>`;
  }

  function renderAppearance(): void {
    const s = settings!;
    content.innerHTML = `
      <header class="topbar"><div><h1>外观</h1><p class="sub">主题、贴纸颜色和新建便签的默认样式</p></div></header>
      <div class="panel">
        <h3>主题</h3>
        <div class="seg" id="theme-seg">
          ${(["light", "dark", "system"] as const)
            .map((t) => `<button class="seg-btn ${s.theme === t ? "on" : ""}" data-theme="${t}">${t === "light" ? "浅色" : t === "dark" ? "深色" : "跟随系统"}</button>`)
            .join("")}
        </div>
      </div>
      <div class="panel">
        <h3>新建便签默认值</h3>
        <div class="field-row"><span>颜色</span><div class="swatches">${NOTE_COLORS.map(
          (c) => `<button class="swatch ${c.key === s.default_color ? "on" : ""}" data-color="${c.key}" title="${c.name}" style="background:${c.light.paper}"></button>`,
        ).join("")}</div></div>
        <label class="range-row"><span>透明度 <b id="op-val">${Math.round(s.default_opacity * 100)}%</b></span>
          <input type="range" id="set-opacity" min="0.35" max="1" step="0.01" value="${s.default_opacity}" /></label>
        <div class="form-grid">
          <label>字号<input type="number" id="set-font" min="10" max="40" value="${s.default_font_size}" /></label>
          <label>默认宽度<input type="number" id="set-w" min="180" max="1200" value="${s.default_size[0]}" /></label>
          <label>默认高度<input type="number" id="set-h" min="140" max="1200" value="${s.default_size[1]}" /></label>
        </div>
        <label class="check"><input type="checkbox" id="set-pinned" ${s.default_pinned ? "checked" : ""} /> 新便签默认置顶</label>
      </div>`;
  }

  function renderAi(): void {
    const s = settings!;
    const ai = s.ai || { enabled: true, mode: "standard", base_url: "", model: "", api_key: "" };
    const mode = normalizeAiMode(aiMode);
    const modes: { key: string; name: string; desc: string }[] = [
      { key: "fast", name: "快速", desc: "一轮完成，直接生成计划，不做检查" },
      { key: "standard", name: "标准", desc: "生成后检查一轮（默认）" },
      { key: "precise", name: "精准", desc: "多轮检查，直到通过或达到上限" },
    ];
    content.innerHTML = `
      <header class="topbar"><div><h1>AI 智能增强</h1><p class="sub">先看计划，确认后再执行，只发送文字</p></div>
        <div class="toolbar"><button class="btn btn-primary" id="save-ai">保存设置</button></div></header>
      <div class="panel">
        <label class="switch-row"><div><b>启用</b><span>关闭后便签菜单里的「AI 智能增强」会提示未开启</span></div>
          <input type="checkbox" id="ai-enabled" ${ai.enabled ? "checked" : ""} /></label>
      </div>
      <div class="panel">
        <h3>模式</h3>
        <p class="panel-sub">控制生成计划后的检查次数，精准模式调用次数更多。</p>
        <div class="seg" id="ai-mode-seg">
          ${modes.map((m) => `<button class="seg-btn ${mode === m.key ? "on" : ""}" data-ai-mode="${m.key}">${m.name}</button>`).join("")}
        </div>
        <div class="ai-mode-desc">
          ${modes.map((m) => `<div class="${mode === m.key ? "on" : ""}" data-ai-mode-desc="${m.key}"><b>${m.name}${m.key === "standard" ? "（默认）" : ""}</b><span>${m.desc}</span></div>`).join("")}
        </div>
      </div>
      <div class="panel">
        <h3>接口</h3>
        <p class="panel-sub">默认用内置免费模型（讯飞星火 <code>lite</code>），和北风、微信读书个人版共用同一套配置，不用填写。要换成自己的模型，填下面三项即可（OpenAI 兼容的 <code>/chat/completions</code> 接口）。</p>
        <div class="form-grid">
          <label>接口地址<input type="text" id="ai-base" placeholder="留空用内置：https://spark-api-open.xf-yun.com/v1" value="${escapeHtml(ai.base_url)}" /></label>
          <label>模型<input type="text" id="ai-model" placeholder="留空用内置：lite" value="${escapeHtml(ai.model)}" /></label>
          <label>密钥<input type="password" id="ai-key" placeholder="留空用内置密钥" value="${escapeHtml(ai.api_key)}" /></label>
        </div>
        <p class="panel-sub">只发送文字，不读图片。密钥只存在本机 <code>settings.json</code>，备份和导出时不带密钥。在便签菜单 →「AI 智能增强」里输入要求，先生成操作计划（追加、替换、标签、颜色、置顶、提醒、新建、删除），确认后执行。</p>
      </div>`;
  }

  function renderData(): void {
    const s = settings!;
    const u = usage;
    content.innerHTML = `
      <header class="topbar"><div><h1>数据</h1><p class="sub">所有内容都在本机，不上传</p></div>
        <div class="toolbar"><button class="btn" id="refresh-usage">刷新占用</button></div></header>
      <div class="panel">
        <h3>占用</h3>
        ${u ? `<div class="usage-grid">
          <div><span>便签</span><b>${u.note_count} 张</b></div>
          <div><span>便签文件</span><b>${formatBytes(u.notes_bytes)}</b></div>
          <div><span>图片</span><b>${formatBytes(u.images_bytes)}</b></div>
          <div><span>备份</span><b>${u.backup_count} 份 · ${formatBytes(u.backups_bytes)}</b></div>
          <div><span>WebView 缓存</span><b>${formatBytes(u.webview_bytes)}</b></div>
          <div><span>数据总计</span><b>${formatBytes(u.data_bytes)}</b></div>
        </div>` : `<div class="muted-line">正在统计…</div>`}
        <div class="path-list">
          <div><span>数据目录</span><code>${escapeHtml(u?.paths.data_dir || s.data_dir || "")}</code><button class="btn btn-sm" data-folder="data">打开</button></div>
          <div><span>备份目录</span><code>${escapeHtml(u?.paths.backups_dir || "")}</code><button class="btn btn-sm" data-folder="backups">打开</button></div>
          <div><span>缓存目录</span><code>${escapeHtml(u?.paths.webview_dir || "")}</code><button class="btn btn-sm" data-folder="webview">打开</button></div>
        </div>
        <div class="row-actions wrap">
          <button class="btn btn-primary" id="backup-now">立即备份</button>
          <button class="btn" id="export-all">导出全部（zip）</button>
          <button class="btn" id="import-all">导入（zip / md）</button>
          <button class="btn" id="import-folder">导入文件夹</button>
          <button class="btn" id="clear-backups">清理旧备份</button>
          <button class="btn" id="clear-cache">清理 WebView 缓存</button>
        </div>
      </div>
      <div class="panel">
        <h3>修改数据文件夹</h3>
        <p class="panel-sub">默认在 AppData。改到别的文件夹时，请选一个空文件夹，现有便签会一起移过去。</p>
        <div class="row-input"><input type="text" id="new-data-dir" placeholder="例如 D:\\便签贴数据" value="${escapeHtml(s.data_dir || "")}" /><button class="btn" id="apply-data-dir">应用</button></div>
      </div>
      <div class="panel">
        <h3>应用锁</h3>
        <p class="panel-sub">锁定后便签内容在程序里遮住，需要密码才能看。注意：.md 文件本身不加密。</p>
        ${s.lock.enabled
          ? `<div class="row-actions"><button class="btn" id="lock-now">立即锁定</button><button class="btn" id="change-pw">修改密码</button><button class="btn btn-danger" id="disable-lock">关闭应用锁</button></div>`
          : `<div class="row-input"><input type="password" id="lock-pw" placeholder="设置密码" /><button class="btn btn-primary" id="enable-lock">启用应用锁</button></div>`}
      </div>
      <div class="panel danger-zone">
        <h3>卸载</h3>
        <p class="panel-sub">删除桌面、开始菜单、启动文件夹里的快捷方式和程序本体。之后会询问是否同时删除便签数据。</p>
        <button class="btn btn-danger" id="uninstall-btn">卸载便签贴</button>
      </div>`;
  }

  function renderAbout(): void {
    content.innerHTML = `
      <header class="topbar"><div><h1>关于</h1><p class="sub">${APP_NAME} v${APP_VERSION}</p></div>
        <div class="toolbar"><button class="btn" id="check-update">检查更新</button></div></header>
      <div class="panel">
        <h3>${APP_NAME}</h3>
        <p class="panel-sub">每张便签是桌面上的一张小窗，内容存成本机 Markdown 文件，不联网也能用。</p>
        <div class="update-result" id="update-result"></div>
      </div>
      <div class="panel">
        <h3>更新日志</h3>
        ${CHANGELOG.map((c) => `<div class="log-item"><div class="log-head"><b>v${escapeHtml(c.version)}</b><span>${escapeHtml(c.date)}</span></div><ul>${c.items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul></div>`).join("")}
      </div>
      <div class="panel">
        <h3>求打赏</h3>
        <p class="panel-sub">如果它帮到你，可以请我喝杯奶茶。</p>
        <div class="qr-row">
          <img src="/support-wechat.png" alt="微信收款码" data-zoom="微信收款码" />
          <img src="/support-alipay.jpg" alt="支付宝收款码" data-zoom="支付宝收款码" />
        </div>
      </div>
      <div class="panel">
        <h3>其他作品</h3>
        ${OTHER_WORKS.length ? OTHER_WORKS.map((w) => `<div class="link-row"><button class="btn btn-sm" data-url="${escapeHtml(w.url)}">${escapeHtml(w.name)}</button></div>`).join("") : `<p class="panel-sub">陆续上线。</p>`}
        <p class="panel-sub">开源协议：MIT</p>
      </div>`;
  }

  function parseVersion(release: { tag_name?: string; name?: string }): string {
    const raw = `${release.tag_name || ""} ${release.name || ""}`;
    const m = /(\d+\.\d+\.\d+)/.exec(raw);
    return m ? m[1] : "";
  }

  function versionNewer(latest: string, current: string): boolean {
    const a = latest.split(".").map(Number);
    const b = current.split(".").map(Number);
    for (let i = 0; i < 3; i++) {
      if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
    }
    return false;
  }

  async function checkUpdate(): Promise<void> {
    const box = document.getElementById("update-result");
    if (!box) return;
    box.textContent = "正在检查…";
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(RELEASES_API, { headers: { Accept: "application/vnd.github+json" }, signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const latest = parseVersion(data);
      if (latest && versionNewer(latest, APP_VERSION)) {
        const htmlUrl = String(data?.html_url || "");
        const url = htmlUrl.startsWith("https://github.com/jugu513/desk-notes/") ? htmlUrl : RELEASES_PAGE;
        box.innerHTML = `发现新版本 v${escapeHtml(latest)} <button class="btn btn-sm" data-url="${escapeHtml(url)}">去下载</button>`;
      } else {
        box.textContent = "已经是最新版本。";
      }
    } catch {
      box.textContent = "检查失败，稍后再试。";
    } finally {
      window.clearTimeout(timer);
    }
  }

  async function openUninstallDialog(): Promise<void> {
    const wrap = document.createElement("div");
    wrap.className = "modal-mask";
    wrap.innerHTML = `
      <div class="modal-box" role="dialog" aria-modal="true">
        <h3>卸载便签贴</h3>
        <p>将删除快捷方式和程序本体。要同时删除便签数据吗？</p>
        <div class="modal-actions three">
          <button class="btn" data-v="cancel">取消</button>
          <button class="btn" data-v="keep">保留数据</button>
          <button class="btn btn-danger" data-v="delete">删除数据</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    const close = bindModalDialog(wrap, { initialFocus: '[data-v="cancel"]' });
    wrap.addEventListener("click", (e) => {
      const v = (e.target as HTMLElement).closest("[data-v]")?.getAttribute("data-v");
      if (!v) return;
      close();
      if (v === "cancel") return;
      void (async () => {
        const deleteData = v === "delete";
        const ok = await modalConfirm({
          title: deleteData ? "确认卸载并删除数据" : "确认卸载",
          message: deleteData ? "程序本体和全部便签、图片、备份都会被删除，不能恢复。" : "只删除程序本体和快捷方式，便签数据保留在数据目录。",
          confirmText: "卸载",
          danger: true,
        });
        if (!ok) return;
        try {
          await api.uninstallApp(deleteData);
        } catch (err) {
          toast(String(err));
        }
      })();
    });
  }

  // 点击委托
  root.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const nav = t.closest(".nav-item") as HTMLElement | null;
    if (nav?.dataset.tab) {
      setTab(nav.dataset.tab as STab);
      return;
    }
    const go = t.closest("[data-go]") as HTMLElement | null;
    if (go?.dataset.go) {
      setTab(go.dataset.go as STab);
      return;
    }
    const themeBtn = t.closest("button[data-theme]") as HTMLElement | null;
    if (themeBtn?.dataset.theme) {
      void save({ theme: themeBtn.dataset.theme as Settings["theme"] });
      return;
    }
    const aiModeBtn = t.closest("button[data-ai-mode]") as HTMLElement | null;
    if (aiModeBtn?.dataset.aiMode) {
      aiMode = normalizeAiMode(aiModeBtn.dataset.aiMode);
      content.querySelectorAll("button[data-ai-mode]").forEach((el) => el.classList.toggle("on", (el as HTMLElement).dataset.aiMode === aiMode));
      content.querySelectorAll("[data-ai-mode-desc]").forEach((el) => el.classList.toggle("on", (el as HTMLElement).dataset.aiModeDesc === aiMode));
      return;
    }
    const colorBtn = t.closest("button.swatch[data-color]") as HTMLElement | null;
    if (colorBtn?.dataset.color) {
      void save({ default_color: colorBtn.dataset.color });
      return;
    }
    const folder = t.closest("button[data-folder]") as HTMLElement | null;
    if (folder?.dataset.folder) {
      void api.openFolder(folder.dataset.folder).catch((err) => toast(String(err)));
      return;
    }
    const zoom = t.closest("img[data-zoom]") as HTMLImageElement | null;
    if (zoom) {
      const mask = document.createElement("div");
      mask.className = "modal-mask zoom-mask";
      mask.innerHTML = `<img src="${zoom.src}" alt="${zoom.alt}" />`;
      mask.addEventListener("click", () => mask.remove());
      document.body.appendChild(mask);
      return;
    }
    const urlBtn = t.closest("button[data-url]") as HTMLElement | null;
    if (urlBtn?.dataset.url) {
      void api.openUrl(urlBtn.dataset.url);
      return;
    }
    const id = t.id;
    if (id === "save-ai") {
      const ai = {
        enabled: (document.getElementById("ai-enabled") as HTMLInputElement)?.checked ?? true,
        mode: normalizeAiMode(aiMode),
        base_url: (document.getElementById("ai-base") as HTMLInputElement)?.value.trim() || "",
        model: (document.getElementById("ai-model") as HTMLInputElement)?.value.trim() || "",
        api_key: (document.getElementById("ai-key") as HTMLInputElement)?.value.trim() || "",
      };
      const err = validateAi(ai);
      if (err) {
        toast(err);
        return;
      }
      void save({ ai }, "设置已保存").then(() => {
        if (settings) aiMode = normalizeAiMode(settings.ai?.mode);
      });
      return;
    }
    if (id === "save-hotkeys") {
      void save(
        {
          hotkey_new: (document.getElementById("hk-new") as HTMLInputElement).value,
          hotkey_quick: (document.getElementById("hk-quick") as HTMLInputElement).value,
          hotkey_toggle_all: (document.getElementById("hk-toggle") as HTMLInputElement).value,
          hotkey_manager: (document.getElementById("hk-manager") as HTMLInputElement).value,
        },
        "热键已保存",
      ).then(async () => {
        hotkeyErrors = await api.getHotkeyErrors();
        if (hotkeyErrors.length) toast("有热键注册失败");
        render();
      });
      return;
    }
    if (id === "refresh-usage") {
      void api.dataUsage().then((u) => {
        usage = u;
        render();
      });
      return;
    }
    if (id === "backup-now") {
      void api.backupNow().then((p) => {
        toast(`已备份：${p}`);
        return api.dataUsage();
      }).then((u) => {
        usage = u;
        render();
      }).catch((err) => toast(String(err)));
      return;
    }
    if (id === "export-all") {
      void api.exportNotes().then((p) => toast(`已导出：${p}`)).catch((err) => toast(String(err)));
      return;
    }
    if (id === "import-all" || id === "import-folder") {
      void (async () => {
        const path = id === "import-folder" ? await api.pickImportFolder() : await api.pickImportPath();
        if (!path) return;
        try {
          const r = await api.importPath(path);
          toast(`导入 ${r.imported} 张，跳过 ${r.skipped} 张`);
          usage = await api.dataUsage().catch(() => usage);
          render();
        } catch (err) {
          toast(String(err));
        }
      })();
      return;
    }
    if (id === "clear-backups") {
      void (async () => {
        const ok = await modalConfirm({ title: "清理旧备份", message: "删除全部备份 zip 文件。", confirmText: "清理", danger: true });
        if (!ok) return;
        await api.clearBackups();
        usage = await api.dataUsage().catch(() => usage);
        toast("备份已清理");
        render();
      })();
      return;
    }
    if (id === "clear-cache") {
      void api.clearWebviewCache().then((freed) => {
        toast(`已清理 ${formatBytes(freed)}`);
        return api.dataUsage();
      }).then((u) => {
        usage = u;
        render();
      }).catch((err) => toast(String(err)));
      return;
    }
    if (id === "apply-data-dir") {
      const dir = (document.getElementById("new-data-dir") as HTMLInputElement).value.trim();
      void (async () => {
        const ok = await modalConfirm({ title: "修改数据文件夹", message: dir ? `把数据移动到：${dir}\n目标必须是空文件夹。` : "恢复默认 AppData 目录（目标需为空）。", confirmText: "移动" });
        if (!ok) return;
        try {
          settings = await api.setDataDir(dir);
          usage = await api.dataUsage().catch(() => usage);
          toast("数据目录已更新");
          render();
        } catch (err) {
          toast(String(err));
        }
      })();
      return;
    }
    if (id === "enable-lock") {
      const pw = (document.getElementById("lock-pw") as HTMLInputElement).value;
      if (!pw.trim()) return toast("密码不能为空");
      void api.setLock(true, pw).then((s) => {
        settings = s;
        toast("应用锁已启用");
        render();
      }).catch((err) => toast(String(err)));
      return;
    }
    if (id === "lock-now") {
      void api.lockNow();
      return;
    }
    if (id === "change-pw") {
      void (async () => {
        const pw = await modalPrompt({ title: "修改应用锁密码", placeholder: "输入新密码" });
        if (!pw) return;
        try {
          settings = await api.setLock(true, pw);
          toast("密码已更新，请用新密码解锁");
        } catch (err) {
          toast(String(err));
        }
      })();
      return;
    }
    if (id === "disable-lock") {
      void api.setLock(false).then((s) => {
        settings = s;
        toast("应用锁已关闭");
        render();
      }).catch((err) => toast(String(err)));
      return;
    }
    if (id === "uninstall-btn") {
      void openUninstallDialog();
      return;
    }
    if (id === "check-update") {
      void checkUpdate();
      return;
    }
  });

  root.addEventListener("change", (e) => {
    const t = e.target as HTMLElement;
    if (t.id === "set-autostart") void save({ autostart: (t as HTMLInputElement).checked }, "已保存");
    if (t.id === "ai-enabled" && settings) {
      void save(
        { ai: { ...(settings.ai || { enabled: true, mode: "standard", base_url: "", model: "", api_key: "" }), mode: normalizeAiMode(aiMode), enabled: (t as HTMLInputElement).checked } },
        "已保存",
      );
    }
    if (t.id === "set-dock") void save({ dock_edge: (t as HTMLInputElement).checked });
    if (t.id === "set-pinned") void save({ default_pinned: (t as HTMLInputElement).checked });
    if (t.id === "set-font") void save({ default_font_size: Number((t as HTMLInputElement).value) || 15 });
    if (t.id === "set-w" || t.id === "set-h") {
      const w = Number((document.getElementById("set-w") as HTMLInputElement).value) || 280;
      const h = Number((document.getElementById("set-h") as HTMLInputElement).value) || 300;
      void save({ default_size: [w, h] });
    }
  });

  root.addEventListener("input", (e) => {
    const t = e.target as HTMLElement;
    if (t.id === "set-opacity") {
      const val = Number((t as HTMLInputElement).value);
      const label = document.getElementById("op-val");
      if (label) label.textContent = `${Math.round(val * 100)}%`;
      if (settings) settings.default_opacity = val;
    }
  });

  root.addEventListener("pointerup", (e) => {
    const t = e.target as HTMLElement;
    if (t.id === "set-opacity" && settings) {
      void save({ default_opacity: settings.default_opacity });
    }
  });

  const tryUnlock = async () => {
    const ok = await api.unlock(lockInput.value);
    if (ok) await load();
    else {
      $(".lock-err", root).textContent = "密码不对";
      lockInput.select();
    }
  };
  $(".lock-btn", root).addEventListener("click", () => void tryUnlock());
  lockInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") void tryUnlock();
  });

  await onEvent("switch-settings-tab", (t: STab) => {
    if (["general", "appearance", "data", "about"].includes(t)) setTab(t);
  });
  await onEvent("data-changed", async () => {
    usage = await api.dataUsage().catch(() => usage);
    if (tab === "data") render();
  });
  await onEvent("settings-changed", (s: Settings) => {
    settings = s;
    aiMode = normalizeAiMode(s.ai?.mode);
    applyAppTheme(s.theme);
    if (!locked) render();
  });
  await onEvent("locked", () => {
    locked = true;
    lockScreen.classList.remove("hidden");
    lockInput.value = "";
    setTimeout(() => lockInput.focus(), 60);
  });
  await onEvent("unlocked", () => void load());

  await load();
  if (!locked) setTab("general");
  await windowReady(label);
}
