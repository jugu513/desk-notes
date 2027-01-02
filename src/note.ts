import { api, onEvent } from "./api";
import { renderMarkdown } from "./markdown";
import { applyAppTheme, applyNoteTheme, NOTE_COLORS } from "./theme";
import type { AiHistoryEntry, AiPlan, HistoryItem, NoteDto, Settings } from "./types";
import { $, bindModalDialog, debounce, escapeHtml, iconSvg, modalConfirm, modalPrompt, toast, toLocalInputValue } from "./ui";
import {
  currentMonitorInfo,
  currentRect,
  onCloseRequested,
  onMoved,
  onResized,
  setPhysicalPos,
  setPhysicalSize,
  startResize,
  toWindowState,
  windowReady,
  type ResizeDir,
} from "./win";

const TEMPLATES = [
  { key: "meeting", name: "会议纪要" },
  { key: "todo", name: "待办清单" },
  { key: "shopping", name: "购物清单" },
  { key: "week", name: "周计划" },
];

const TEMPLATE_TEXT: Record<string, string> = {
  meeting: "## 会议纪要\n\n- 时间：\n- 参会人：\n\n### 议题\n\n1. \n\n### 结论\n\n- \n\n### 待办\n\n- [ ] \n",
  todo: "## 待办\n\n- [ ] \n- [ ] \n- [ ] \n",
  shopping: "## 购物清单\n\n- [ ] \n- [ ] \n- [ ] \n",
  week: "## 本周计划\n\n### 重要的事\n\n- [ ] \n\n### 其他\n\n- [ ] \n",
};

const RESIZE_HANDLES: { dir: ResizeDir; cls: string }[] = [
  { dir: "North", cls: "rh-n" },
  { dir: "South", cls: "rh-s" },
  { dir: "West", cls: "rh-w" },
  { dir: "East", cls: "rh-e" },
  { dir: "NorthWest", cls: "rh-nw" },
  { dir: "NorthEast", cls: "rh-ne" },
  { dir: "SouthWest", cls: "rh-sw" },
  { dir: "SouthEast", cls: "rh-se" },
];

export async function mountNote(root: HTMLElement, initialId: string, label: string): Promise<void> {
  let id = initialId;
  let note: NoteDto | null = null;
  let settings: Settings | null = null;
  let mode: "edit" | "preview" = "edit";
  let dirty = false;
  let saving = false;
  let saveFailed = false;
  let locked = false;
  let collapsed = false;
  let dockSide: "left" | "right" | null = null;
  let expandedW = 0;
  let expandedH = 0;
  let programmatic = false;
  let menuOpen = false;
  let collapsedTimer: number | undefined;
  let lastSaved = "";

  root.innerHTML = `
    <div class="note-shell">
      <div class="note-card">
        <div class="note-bar" data-tauri-drag-region>
          <span class="note-grip" data-tauri-drag-region>${iconSvg("more", 12)}</span>
          <span class="note-remind-badge hidden" title="已设提醒">${iconSvg("clock", 12)}</span>
          <span class="spacer" data-tauri-drag-region></span>
          <button class="bar-btn" data-act="preview" title="切换 Markdown 预览 (Ctrl+E)">${iconSvg("eye", 14)}</button>
          <button class="bar-btn" data-act="pin" title="置顶">${iconSvg("pin", 14)}</button>
          <button class="bar-btn" data-act="menu" title="菜单">${iconSvg("more", 14)}</button>
          <button class="bar-btn" data-act="close" title="隐藏便签">${iconSvg("close", 14)}</button>
        </div>
        <div class="note-body">
          <textarea class="editor" spellcheck="false" placeholder="写点什么…"></textarea>
          <div class="preview markdown-body hidden"></div>
        </div>
        <div class="note-foot">
          <span class="foot-count"></span>
          <span class="foot-status">已保存</span>
        </div>
        <div class="note-menu hidden"></div>
        <div class="lock-overlay hidden">
          <div class="lock-box">
            <div class="lock-title">便签贴已锁定</div>
            <input type="password" class="lock-input" placeholder="输入密码" />
            <button class="btn btn-primary lock-btn">解锁</button>
            <div class="lock-err"></div>
          </div>
        </div>
      </div>
      <div class="dock-strip"></div>
    </div>`;

  const shell = $(".note-shell", root);
  const card = $(".note-card", root);
  const bar = $(".note-bar", root);
  const editor = $(".editor", root) as HTMLTextAreaElement;
  const preview = $(".preview", root);
  const menu = $(".note-menu", root);
  const footCount = $(".foot-count", root);
  const footStatus = $(".foot-status", root);
  const remindBadge = $(".note-remind-badge", root);
  const lockOverlay = $(".lock-overlay", root);
  const lockInput = $(".lock-input", root) as HTMLInputElement;
  const lockBtn = $(".lock-btn", root);
  const lockErr = $(".lock-err", root);

  for (const h of RESIZE_HANDLES) {
    const div = document.createElement("div");
    div.className = `resize-handle ${h.cls}`;
    div.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      void startResize(h.dir);
    });
    card.appendChild(div);
  }

  function applyVisual(): void {
    if (!note || !settings) return;
    applyAppTheme(settings.theme);
    applyNoteTheme(shell, note.color, note.opacity, settings.theme);
    card.style.setProperty("--note-font", `${note.font_size}px`);
    const pinBtn = bar.querySelector('[data-act="pin"]') as HTMLElement;
    pinBtn.classList.toggle("active", note.pinned);
    remindBadge.classList.toggle("hidden", !note.remind_at);
    if (note.remind_at) {
      remindBadge.title = `提醒：${new Date(note.remind_at).toLocaleString()}${note.reminded ? "（已提醒）" : ""}`;
    }
  }

  function updateFoot(): void {
    if (!note) return;
    footCount.textContent = `${note.word_count} 字`;
    if (saveFailed) footStatus.textContent = "保存失败";
    else if (dirty || saving) footStatus.textContent = "保存中…";
    else footStatus.textContent = "已保存";
  }

  function setPreview(on: boolean): void {
    mode = on ? "preview" : "edit";
    if (on) {
      preview.innerHTML = renderMarkdown(editor.value);
      preview.classList.remove("hidden");
      editor.classList.add("hidden");
      void hydrateImages(preview);
      bar.querySelector('[data-act="preview"]')!.innerHTML = iconSvg("edit", 14);
    } else {
      preview.classList.add("hidden");
      editor.classList.remove("hidden");
      bar.querySelector('[data-act="preview"]')!.innerHTML = iconSvg("eye", 14);
      editor.focus();
    }
  }

  async function hydrateImages(container: HTMLElement): Promise<void> {
    const imgs = Array.from(container.querySelectorAll("img")) as HTMLImageElement[];
    for (const img of imgs) {
      const src = img.getAttribute("src") || "";
      if (src.startsWith("images/")) {
        try {
          const dataUrl = await api.readImage(src);
          if (dataUrl) img.src = dataUrl;
        } catch {
          img.style.display = "none";
        }
      }
    }
  }

  async function save(force = false): Promise<void> {
    if (!note || locked) return;
    if (!dirty && !force) return;
    saving = true;
    updateFoot();
    const content = editor.value;
    try {
      const dto = await api.saveNote(id, content);
      note = { ...note, ...dto, content };
      lastSaved = content;
      dirty = false;
      saveFailed = false;
      updateFoot();
    } catch (e) {
      saveFailed = true;
      updateFoot();
      console.error(e);
    } finally {
      saving = false;
    }
  }

  const debouncedSave = debounce(() => void save(), 300);

  async function load(): Promise<void> {
    try {
      const [dto, s] = await Promise.all([api.getNote(id), api.getSettings()]);
      note = dto;
      settings = s;
      locked = false;
      lockOverlay.classList.add("hidden");
      editor.disabled = false;
      editor.value = dto.content;
      lastSaved = dto.content;
      dirty = false;
      applyVisual();
      updateFoot();
      renderMenu();
      setPreview(false);
    } catch (e) {
      if (String(e).includes("锁定")) {
        showLock();
      } else {
        footStatus.textContent = "加载失败";
      }
    }
  }

  function showLock(): void {
    locked = true;
    lockOverlay.classList.remove("hidden");
    editor.disabled = true;
    lockInput.value = "";
    setTimeout(() => lockInput.focus(), 50);
  }

  async function doUnlock(): Promise<void> {
    const ok = await api.unlock(lockInput.value);
    if (ok) {
      await load();
    } else {
      lockErr.textContent = "密码不对";
      lockInput.select();
    }
  }
  lockBtn.addEventListener("click", () => void doUnlock());
  lockInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") void doUnlock();
  });

  function renderMenu(): void {
    if (!note) return;
    const colorBtns = NOTE_COLORS.map(
      (c) => `<button class="swatch ${c.key === note!.color ? "on" : ""}" data-color="${c.key}" title="${c.name}" style="background:${c.light.paper}"></button>`,
    ).join("");
    const templates = editor.value.trim()
      ? ""
      : `<div class="menu-sep"></div><div class="menu-label">模板</div><div class="menu-tpl">${TEMPLATES.map(
          (t) => `<button class="btn btn-sm" data-tpl="${t.key}">${t.name}</button>`,
        ).join("")}</div>`;
    menu.innerHTML = `
      <div class="menu-label">颜色</div>
      <div class="menu-swatches">${colorBtns}</div>
      <div class="menu-sep"></div>
      <div class="menu-row"><span>透明度</span><input type="range" min="0.35" max="1" step="0.01" value="${note.opacity}" data-act="opacity" /></div>
      <div class="menu-row"><span>字号</span><span class="font-ctl"><button class="btn btn-sm" data-act="font-dec">A-</button><b>${note.font_size}</b><button class="btn btn-sm" data-act="font-inc">A+</button></span></div>
      <div class="menu-sep"></div>
      <div class="menu-label">提醒</div>
      <div class="menu-row"><input type="datetime-local" class="menu-remind" value="${toLocalInputValue(note.remind_at)}" /><button class="btn btn-sm" data-act="remind-set">设置</button></div>
      ${note.remind_at ? `<button class="btn btn-sm menu-wide" data-act="remind-clear">清除提醒</button>` : ""}
      <div class="menu-sep"></div>
      <div class="menu-label">标签（逗号分隔）</div>
      <div class="menu-row"><input type="text" class="menu-tags" value="${escapeHtml(note.tags.join("，"))}" placeholder="工作，灵感" /><button class="btn btn-sm" data-act="tags-save">保存</button></div>
      ${templates}
      <div class="menu-sep"></div>
      <div class="menu-grid">
        <button class="menu-item" data-act="history">历史版本</button>
        <button class="menu-item" data-act="ai">AI 智能增强</button>
        <button class="menu-item" data-act="rename">重命名文件</button>
        <button class="menu-item" data-act="hide">隐藏便签</button>
        <button class="menu-item danger" data-act="delete">删除到回收站</button>
      </div>`;
  }

  function formatHistTime(at: string): string {
    const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(at);
    if (!m) return at;
    return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6]}`;
  }

  async function openHistoryDialog(): Promise<void> {
    openMenu(false);
    if (!note) return;
    let items: HistoryItem[] = [];
    try {
      items = await api.listNoteHistory(id);
    } catch (e) {
      toast(String(e));
      return;
    }
    const mask = document.createElement("div");
    mask.className = "modal-mask";
    const rows = items.length
      ? items
          .map(
            (it) => `<div class="hist-row">
              <div class="hist-main"><b>${escapeHtml(formatHistTime(it.at))}</b><span>${escapeHtml(it.preview || "（空白）")}</span></div>
              <button class="btn btn-sm" data-at="${escapeHtml(it.at)}">恢复</button>
            </div>`,
          )
          .join("")
      : `<div class="hist-empty">还没有历史版本，保存过几次后会自动留下最近 10 份旧内容。</div>`;
    mask.innerHTML = `<div class="modal-box hist-box" role="dialog" aria-modal="true">
      <h3>历史版本</h3>
      <p class="panel-sub">每次保存前自动留一份旧内容，最多留 10 份。</p>
      <div class="hist-list">${rows}</div>
      <div class="modal-actions"><button class="btn" data-v="close">关闭</button></div>
    </div>`;
    document.body.appendChild(mask);
    const closeDialog = bindModalDialog(mask, { initialFocus: '[data-v="close"]' });
    mask.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (t === mask || t.dataset.v === "close") {
        closeDialog();
        return;
      }
      const btn = t.closest("[data-at]") as HTMLElement | null;
      if (!btn || !btn.dataset.at) return;
      const at = btn.dataset.at;
      void (async () => {
        const ok = await modalConfirm({
          title: "恢复历史版本",
          message: "会用这个版本覆盖当前内容，当前内容也会留一份历史。",
          confirmText: "恢复",
        });
        if (!ok) return;
        try {
          const dto = await api.restoreNoteHistory(id, at);
          note = { ...dto };
          editor.value = dto.content;
          lastSaved = dto.content;
          dirty = false;
          saveFailed = false;
          updateFoot();
          if (mode === "preview") {
            setPreview(false);
            setPreview(true);
          }
          closeDialog();
          toast("已恢复历史版本");
        } catch (err) {
          toast(String(err));
        }
      })();
    });
  }

  function aiModeText(m: string | undefined): string {
    if (m === "fast") return "快速";
    if (m === "precise") return "精准";
    return "标准";
  }

  function shortText(s: string, max: number): string {
    const t = s.replace(/\s+/g, " ").trim();
    return t.length > max ? t.slice(0, max) + "…" : t;
  }

  async function openAiDialog(): Promise<void> {
    openMenu(false);
    if (!note) return;
    if (settings?.ai && settings.ai.enabled === false) {
      toast("AI 智能增强未开启，请先到设置里开启");
      return;
    }
    const currentMode = aiModeText(settings?.ai?.mode);
    const mask = document.createElement("div");
    mask.className = "modal-mask";
    mask.innerHTML = `<div class="modal-box ai-box" role="dialog" aria-modal="true">
      <h3>AI 智能增强</h3>
      <p class="panel-sub">只发送文字，不读图片。生成计划后确认才会执行。当前模式：<b class="ai-mode">${currentMode}</b></p>
      <div class="ai-actions">
        <button class="btn btn-sm" data-ai-quick="summary">总结要点</button>
        <button class="btn btn-sm" data-ai-quick="todos">提取待办</button>
        <button class="btn btn-sm ai-oneclick" title="自动判断类型并追加整理结果，可撤回">快速整理</button>
      </div>
      <div class="ai-input-row">
        <input type="text" class="ai-input" placeholder="输入要求，例如：提取待办" />
        <button class="btn btn-primary ai-generate">生成计划</button>
      </div>
      <div class="ai-plan-wrap hidden">
        <div class="menu-label">执行计划</div>
        <pre class="ai-plan"></pre>
      </div>
      <div class="ai-review hidden"></div>
      <div class="ai-result hidden"></div>
      <div class="ai-history-wrap">
        <div class="menu-label">操作记录</div>
        <div class="ai-history"></div>
      </div>
      <div class="modal-actions">
        <button class="btn" data-v="close">关闭</button>
        <button class="btn btn-primary ai-confirm" disabled>确认执行</button>
      </div>
    </div>`;
    document.body.appendChild(mask);
    const closeDialog = bindModalDialog(mask, { initialFocus: ".ai-input" });
    const inputEl = mask.querySelector(".ai-input") as HTMLInputElement;
    const generateBtn = mask.querySelector(".ai-generate") as HTMLButtonElement;
    const confirmBtn = mask.querySelector(".ai-confirm") as HTMLButtonElement;
    const planWrap = mask.querySelector(".ai-plan-wrap") as HTMLElement;
    const planEl = mask.querySelector(".ai-plan") as HTMLElement;
    const reviewEl = mask.querySelector(".ai-review") as HTMLElement;
    const resultEl = mask.querySelector(".ai-result") as HTMLElement;
    const historyEl = mask.querySelector(".ai-history") as HTMLElement;
    let plan: AiPlan | null = null;
    let planInstruction = "";
    let busy = false;
    let applied = false;

    function resetPlan(showHint: boolean): void {
      plan = null;
      planInstruction = "";
      planWrap.classList.add("hidden");
      confirmBtn.disabled = true;
      if (showHint) {
        reviewEl.classList.remove("hidden");
        reviewEl.innerHTML = `<div class="ai-review-head"><b class="warn">指令已修改，请重新生成计划</b></div>`;
      } else {
        reviewEl.classList.add("hidden");
        reviewEl.textContent = "";
      }
    }

    const setBusy = (v: boolean): void => {
      busy = v;
      generateBtn.disabled = v;
      mask.querySelectorAll("[data-ai-quick], .ai-oneclick").forEach((b) => ((b as HTMLButtonElement).disabled = v));
      confirmBtn.disabled = v || applied || !plan || !plan.plan.trim();
    };

    function renderHistory(items: AiHistoryEntry[]): void {
      if (!items.length) {
        historyEl.innerHTML = `<div class="hist-empty">还没有操作记录。</div>`;
        return;
      }
      historyEl.innerHTML = items
        .map((it) => {
          const stateText = it.undone ? "已撤回" : it.undoable ? "可撤回" : "仅留痕";
          const stateCls = it.undone ? "undone" : it.undoable ? "can" : "trace";
          const msg = (it.messages || []).join("；");
          const cmd = it.instruction || it.choice || "（无指令）";
          return `<div class="ai-hist-row" data-hid="${escapeHtml(it.id)}">
            <div class="ai-hist-main">
              <div class="ai-hist-meta">
                <span>${escapeHtml(it.at)}</span>
                <span>${escapeHtml(aiModeText(it.mode))}模式</span>
                <span class="ai-hist-state ${stateCls}">${stateText}</span>
              </div>
              <div class="ai-hist-body">${escapeHtml(shortText(cmd, 24))}${msg ? " · " + escapeHtml(shortText(msg, 30)) : ""}</div>
            </div>
            ${!it.undone && it.undoable ? `<button class="btn btn-sm ai-undo" data-undo="${escapeHtml(it.id)}">撤回</button>` : ""}
          </div>`;
        })
        .join("");
    }

    async function loadHistory(): Promise<void> {
      try {
        const list = await api.aiHistoryList();
        renderHistory(list.slice(0, 10));
      } catch (err) {
        historyEl.innerHTML = `<div class="hist-empty">${escapeHtml(String(err))}</div>`;
      }
    }

    async function refreshNote(): Promise<boolean> {
      try {
        const dto = await api.getNote(id);
        note = { ...dto };
        editor.value = dto.content;
        lastSaved = dto.content;
        dirty = false;
        saveFailed = false;
        updateFoot();
        applyVisual();
        renderMenu();
        if (mode === "preview") {
          setPreview(false);
          setPreview(true);
        }
        return true;
      } catch {
        // 便签已被删除
        return false;
      }
    }

    async function generate(): Promise<void> {
      if (busy) return;
      const instruction = inputEl.value.trim();
      if (!instruction) {
        toast("请先输入要做什么");
        inputEl.focus();
        return;
      }
      plan = null;
      planInstruction = "";
      applied = false;
      resultEl.classList.add("hidden");
      resultEl.textContent = "";
      planWrap.classList.add("hidden");
      reviewEl.classList.remove("hidden");
      reviewEl.textContent = "正在生成计划…";
      setBusy(true);
      try {
        if (dirty) await save();
        if (!mask.isConnected) return;
        const res = await api.aiPlanNote(id, instruction);
        if (!mask.isConnected) return;
        plan = res;
        planInstruction = instruction;
        if (inputEl.value.trim() !== planInstruction) {
          resetPlan(true);
          return;
        }
        planEl.textContent = res.plan || "（没有生成可执行的操作）";
        planWrap.classList.remove("hidden");
        const status = res.authorized ? "检查通过" : "需确认";
        reviewEl.innerHTML = `<div class="ai-review-head"><b class="${res.authorized ? "ok" : "warn"}">${status}</b><span>${escapeHtml(aiModeText(res.mode))}模式 · 共 ${res.rounds} 轮</span></div><div class="ai-review-note">${escapeHtml(res.review || "")}</div>`;
      } catch (err) {
        if (!mask.isConnected) return;
        plan = null;
        planInstruction = "";
        planWrap.classList.add("hidden");
        reviewEl.classList.add("hidden");
        resultEl.classList.remove("hidden");
        resultEl.textContent = String(err);
      } finally {
        if (mask.isConnected) setBusy(false);
      }
    }

    async function apply(): Promise<void> {
      if (busy || !plan || !plan.plan.trim()) return;
      if (inputEl.value.trim() !== planInstruction) {
        resetPlan(true);
        toast("指令已修改，请重新生成计划");
        return;
      }
      setBusy(true);
      try {
        if (dirty) await save();
        if (!mask.isConnected) return;
        const res = await api.aiApplyNote(id, planInstruction, plan);
        if (!mask.isConnected) {
          await refreshNote();
          return;
        }
        resultEl.classList.remove("hidden");
        resultEl.textContent = res.messages.length ? res.messages.join("\n") : "已执行";
        applied = true;
        resetPlan(false);
        const ok = await refreshNote();
        if (!ok) {
          closeDialog();
          return;
        }
        await loadHistory();
        if (!mask.isConnected) return;
        toast("已执行");
      } catch (err) {
        if (!mask.isConnected) return;
        resultEl.classList.remove("hidden");
        resultEl.textContent = String(err);
      } finally {
        if (mask.isConnected) setBusy(false);
      }
    }

    async function oneClick(): Promise<void> {
      if (busy) return;
      setBusy(true);
      resultEl.classList.remove("hidden");
      resultEl.textContent = "正在整理…";
      try {
        if (dirty) await save();
        if (!mask.isConnected) return;
        const res = await api.aiQuickNote(id);
        if (!mask.isConnected) {
          await refreshNote();
          return;
        }
        resultEl.textContent = res.messages.length ? res.messages.join("\n") : "已整理";
        const ok = await refreshNote();
        if (!ok) {
          closeDialog();
          return;
        }
        await loadHistory();
        if (!mask.isConnected) return;
        toast(res.messages[0] || "整理完成");
      } catch (err) {
        if (!mask.isConnected) return;
        resultEl.textContent = String(err);
      } finally {
        if (mask.isConnected) setBusy(false);
      }
    }

    async function undo(historyId: string): Promise<void> {
      if (busy) return;
      setBusy(true);
      try {
        const res = await api.aiHistoryUndo(historyId);
        if (!mask.isConnected) {
          await refreshNote();
          return;
        }
        resultEl.classList.remove("hidden");
        resultEl.textContent = res.messages.length ? res.messages.join("\n") : "已撤回";
        const ok = await refreshNote();
        if (!ok) {
          closeDialog();
          return;
        }
        await loadHistory();
        if (!mask.isConnected) return;
        toast(res.messages[0] || "已撤回");
      } catch (err) {
        if (!mask.isConnected) return;
        resultEl.classList.remove("hidden");
        resultEl.textContent = String(err);
      } finally {
        if (mask.isConnected) setBusy(false);
      }
    }

    mask.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (t === mask || t.dataset.v === "close") {
        closeDialog();
        return;
      }
      const quick = t.closest("[data-ai-quick]") as HTMLElement | null;
      if (quick?.dataset.aiQuick) {
        inputEl.value = quick.dataset.aiQuick === "todos" ? "提取待办" : "总结要点";
        void generate();
        return;
      }
      if (t.closest(".ai-oneclick")) {
        void oneClick();
        return;
      }
      const undoBtn = t.closest("[data-undo]") as HTMLElement | null;
      if (undoBtn?.dataset.undo) {
        void undo(undoBtn.dataset.undo);
        return;
      }
      if (t.closest(".ai-generate")) {
        void generate();
        return;
      }
      if (t.closest(".ai-confirm")) {
        void apply();
      }
    });
    inputEl.addEventListener("input", () => {
      if (plan || planInstruction) resetPlan(true);
    });
    inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        void generate();
      }
    });
    void loadHistory();
  }

  function openMenu(open: boolean): void {
    menuOpen = open;
    menu.classList.toggle("hidden", !open);
    if (open) renderMenu();
  }

  async function patch(patch: Parameters<typeof api.updateNoteMeta>[1]): Promise<void> {
    if (!note) return;
    try {
      const dto = await api.updateNoteMeta(id, patch);
      note = { ...note, ...dto, content: editor.value };
      applyVisual();
      renderMenu();
    } catch (e) {
      console.error(e);
    }
  }

  // 顶部按钮
  bar.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest("[data-act]") as HTMLElement | null;
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === "preview") setPreview(mode === "edit");
    if (act === "pin" && note) void patch({ pinned: !note.pinned });
    if (act === "menu") openMenu(!menuOpen);
    if (act === "close") {
      void save(true).then(() => api.hideNote(id));
    }
  });

  // 菜单交互
  menu.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const sw = t.closest("[data-color]") as HTMLElement | null;
    if (sw) {
      void patch({ color: sw.dataset.color });
      return;
    }
    const tpl = t.closest("[data-tpl]") as HTMLElement | null;
    if (tpl && note) {
      editor.value = TEMPLATE_TEXT[tpl.dataset.tpl || ""] || "";
      dirty = true;
      updateFoot();
      void save();
      openMenu(false);
      return;
    }
    const act = (t.closest("[data-act]") as HTMLElement | null)?.dataset.act;
    if (!act || !note) return;
    if (act === "font-dec") void patch({ font_size: Math.max(10, note.font_size - 1) });
    if (act === "font-inc") void patch({ font_size: Math.min(40, note.font_size + 1) });
    if (act === "remind-set") {
      const input = menu.querySelector(".menu-remind") as HTMLInputElement;
      if (!input.value) return;
      void patch({ remind_at: new Date(input.value).toISOString() });
      openMenu(false);
    }
    if (act === "remind-clear") {
      void patch({ remind_at: "" });
      openMenu(false);
    }
    if (act === "tags-save") {
      const input = menu.querySelector(".menu-tags") as HTMLInputElement;
      const tags = input.value.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
      void patch({ tags });
    }
    if (act === "history") {
      void openHistoryDialog();
      return;
    }
    if (act === "ai") {
      void openAiDialog();
      return;
    }
    if (act === "rename") {
      openMenu(false);
      void (async () => {
        const name = await modalPrompt({ title: "重命名文件", value: note!.id, placeholder: "文件名（不含 .md）" });
        if (!name || name.trim() === note!.id) return;
        try {
          await save();
          const dto = await api.renameNote(id, name.trim());
          if (dto.id !== id) {
            id = dto.id;
            note = { ...note!, ...dto, content: editor.value };
          }
        } catch (err) {
          void modalConfirm({ title: "重命名失败", message: String(err), confirmText: "知道了", cancelText: "关闭" });
        }
      })();
    }
    if (act === "hide") {
      openMenu(false);
      void save(true).then(() => api.hideNote(id));
    }
    if (act === "delete") {
      openMenu(false);
      void (async () => {
        const ok = await modalConfirm({ title: "删除便签", message: "文件会移到系统回收站，可以从回收站还原。", confirmText: "删除", danger: true });
        if (!ok) return;
        try {
          await api.deleteNote(id);
        } catch (err) {
          void modalConfirm({ title: "删除失败", message: String(err), confirmText: "知道了", cancelText: "关闭" });
        }
      })();
    }
  });

  const debouncedOpacity = debounce((val: number) => {
    void api.updateNoteMeta(id, { opacity: val }).catch(() => {});
  }, 200);

  menu.addEventListener("input", (e) => {
    const t = e.target as HTMLElement;
    if (t.matches('[data-act="opacity"]') && note) {
      const val = Number((t as HTMLInputElement).value);
      note.opacity = val;
      applyNoteTheme(shell, note.color, val, settings!.theme);
      debouncedOpacity(val);
    }
  });

  // 点击菜单外关闭
  document.addEventListener("pointerdown", (e) => {
    if (!menuOpen) return;
    const t = e.target as Node;
    if (!menu.contains(t) && !bar.contains(t)) openMenu(false);
  });

  editor.addEventListener("input", () => {
    dirty = true;
    saveFailed = false;
    if (note) note.word_count = Array.from(editor.value).filter((c) => !/\s/.test(c)).length;
    updateFoot();
    debouncedSave();
  });
  editor.addEventListener("blur", () => {
    void save();
  });

  preview.addEventListener("click", (e) => {
    const a = (e.target as HTMLElement).closest("a") as HTMLAnchorElement | null;
    if (a && a.href) {
      e.preventDefault();
      void api.openUrl(a.href);
    }
  });
  preview.addEventListener("dblclick", () => setPreview(false));

  // 粘贴图片
  editor.addEventListener("paste", (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((it) => it.type.startsWith("image/"));
    if (!imgItem) return;
    const file = imgItem.getAsFile();
    if (!file) return;
    e.preventDefault();
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const ext = (file.type.split("/")[1] || "png").replace("jpeg", "jpg");
        const data = String(reader.result || "");
        const rel = await api.saveImage(id, data.split(",")[1] || data, ext);
        const insert = `\n![图片](${rel})\n`;
        const start = editor.selectionStart;
        const end = editor.selectionEnd;
        editor.value = editor.value.slice(0, start) + insert + editor.value.slice(end);
        editor.selectionStart = editor.selectionEnd = start + insert.length;
        dirty = true;
        updateFoot();
        void save();
      } catch (err) {
        console.error(err);
      }
    };
    reader.readAsDataURL(file);
  });

  // 快捷键
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "e") {
      e.preventDefault();
      setPreview(mode === "edit");
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      void save(true);
    } else if (e.key === "Escape" && menuOpen) {
      openMenu(false);
    }
  });

  // 关闭拦截：隐藏而不是销毁
  await onCloseRequested(async () => {
    await save(true);
    await api.hideNote(id);
  });

  // 事件
  await onEvent("flush-save", () => void save(true));
  await onEvent("note-meta-changed", (payload) => {
    if (payload?.id !== id || !note) return;
    void api.getNote(id).then((dto) => {
      if (!note) return;
      note = {
        ...note,
        color: dto.color,
        pinned: dto.pinned,
        opacity: dto.opacity,
        font_size: dto.font_size,
        tags: dto.tags,
        remind_at: dto.remind_at,
        reminded: dto.reminded,
      };
      applyVisual();
      if (!menuOpen) renderMenu();
    }).catch(() => {});
  });
  await onEvent("settings-changed", (s: Settings) => {
    settings = s;
    applyVisual();
  });
  await onEvent("locked", () => showLock());
  await onEvent("unlocked", () => void load());
  await onEvent("reminders-fired", () => {
    if (note) void api.getNote(id).then((dto) => {
      if (note) note.reminded = dto.reminded;
      applyVisual();
    }).catch(() => {});
  });
  await onEvent("notes-external-changed", (ids: string[]) => {
    if (!Array.isArray(ids) || !ids.includes(id) || !note || locked) return;
    void api
      .getNote(id)
      .then((dto) => {
        if (!note) return;
        // 自己刚保存的内容不提示
        if (dto.content === lastSaved || dto.content === editor.value) return;
        const editing = document.activeElement === editor || dirty;
        if (editing) {
          toast("文件在外部被修改，保存会覆盖外部内容");
          return;
        }
        note = { ...note, ...dto };
        editor.value = dto.content;
        lastSaved = dto.content;
        dirty = false;
        updateFoot();
        if (mode === "preview") {
          setPreview(false);
          setPreview(true);
        }
        toast("已同步外部修改");
      })
      .catch(() => {});
  });

  // 窗口位置保存与贴边收起
  async function saveWindowState(): Promise<void> {
    if (!note || collapsed || programmatic) return;
    const rect = await currentRect();
    if (!rect) return;
    await api.setNoteWindowState(id, toWindowState(rect, { expanded_w: expandedW || null })).catch(() => {});
  }
  const debouncedSaveWin = debounce(() => void saveWindowState(), 350);

  async function collapse(): Promise<void> {
    if (collapsed || !settings?.dock_edge) return;
    const rect = await currentRect();
    const mon = await currentMonitorInfo();
    if (!rect || !mon) return;
    expandedW = rect.w;
    expandedH = rect.h;
    const cw = Math.round(30 * rect.scale);
    const newX = dockSide === "left" ? mon.x : mon.x + mon.w - cw;
    collapsed = true;
    programmatic = true;
    shell.classList.add("collapsed");
    await setPhysicalSize(cw, rect.h);
    await setPhysicalPos(newX, rect.y);
    await api.updateNoteMeta(id, { collapsed: true }).catch(() => {});
    window.setTimeout(() => (programmatic = false), 350);
  }

  async function expand(): Promise<void> {
    if (!collapsed) return;
    const rect = await currentRect();
    const mon = await currentMonitorInfo();
    if (!rect || !mon) return;
    const w = expandedW || Math.round(280 * rect.scale);
    const h = expandedH || rect.h;
    const newX = dockSide === "left" ? mon.x : mon.x + mon.w - w;
    collapsed = false;
    programmatic = true;
    shell.classList.remove("collapsed");
    await setPhysicalSize(w, h);
    await setPhysicalPos(newX, rect.y);
    await api.updateNoteMeta(id, { collapsed: false }).catch(() => {});
    window.setTimeout(() => (programmatic = false), 350);
  }

  async function checkDock(): Promise<void> {
    if (!settings?.dock_edge || collapsed || programmatic) return;
    const rect = await currentRect();
    const mon = await currentMonitorInfo();
    if (!rect || !mon) return;
    const threshold = 8 * rect.scale;
    if (rect.x <= mon.x + threshold) dockSide = "left";
    else if (rect.x + rect.w >= mon.x + mon.w - threshold) dockSide = "right";
    else dockSide = null;
    if (dockSide) await collapse();
  }

  await onMoved(() => {
    if (programmatic) return;
    if (collapsed) return;
    void checkDock().then(() => debouncedSaveWin());
  });
  await onResized(() => {
    if (programmatic || collapsed) return;
    debouncedSaveWin();
  });

  shell.addEventListener("mouseenter", () => {
    if (collapsedTimer) window.clearTimeout(collapsedTimer);
    if (collapsed) void expand();
  });
  shell.addEventListener("mouseleave", () => {
    if (!dockSide || collapsed) return;
    collapsedTimer = window.setTimeout(() => {
      if (document.activeElement !== editor && !menuOpen) void collapse();
    }, 500);
  });

  // 启动
  const boot = await api.bootstrap().catch(() => null);
  if (boot) {
    settings = boot.settings;
    locked = boot.locked;
  }
  if (locked) {
    showLock();
  } else {
    await load();
    setTimeout(() => editor.focus(), 60);
  }
  await windowReady(label);
}
