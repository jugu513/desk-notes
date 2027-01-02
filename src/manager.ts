import { api, onEvent } from "./api";
import { applyAppTheme, NOTE_COLORS } from "./theme";
import type { CountdownDto, NoteListItem, Settings } from "./types";
import { $, bindModalDialog, escapeHtml, formatDateTime, formatRelative, iconSvg, localDateStr, modalConfirm, toast } from "./ui";
import { windowReady } from "./win";

type Tab = "notes" | "schedule" | "calendar" | "countdown";

export async function mountManager(root: HTMLElement, label: string): Promise<void> {
  let settings: Settings | null = null;
  let notes: NoteListItem[] = [];
  let countdowns: CountdownDto[] = [];
  let tab: Tab = "notes";
  let query = "";
  let tagFilter = "";
  let sortBy: "updated" | "created" | "title" = "updated";
  let locked = false;
  let knownTags: string[] = [];
  let calMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let selectedDate = localDateStr(new Date());

  root.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <div class="brand"><span class="brand-mark">${iconSvg("note", 18)}</span><span>便签贴</span></div>
        <nav class="nav">
          <button class="nav-item" data-tab="notes">${iconSvg("note", 15)}<span>便签</span></button>
          <button class="nav-item" data-tab="schedule">${iconSvg("clock", 15)}<span>日程</span></button>
          <button class="nav-item" data-tab="calendar">${iconSvg("calendar", 15)}<span>日历</span></button>
          <button class="nav-item" data-tab="countdown">${iconSvg("hourglass", 15)}<span>倒计时</span></button>
        </nav>
        <div class="side-foot">
          <button class="btn btn-primary btn-block" data-act="new-note">${iconSvg("plus", 14)} 新建便签</button>
          <button class="btn btn-block" data-act="settings">${iconSvg("gear", 14)} 设置</button>
        </div>
      </aside>
      <main class="main">
        <div class="content" id="content"></div>
      </main>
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

  function setTab(t: Tab): void {
    tab = t;
    document.querySelectorAll(".nav-item").forEach((el) => {
      el.classList.toggle("active", (el as HTMLElement).dataset.tab === t);
    });
    render();
  }

  async function loadAll(): Promise<void> {
    const boot = await api.bootstrap();
    settings = boot.settings;
    locked = boot.locked;
    if (locked) {
      lockScreen.classList.remove("hidden");
      lockInput.value = "";
      setTimeout(() => lockInput.focus(), 60);
      return;
    }
    lockScreen.classList.add("hidden");
    applyAppTheme(settings.theme);
    countdowns = await api.listCountdowns();
    notes = await fetchNotes();
    render();
  }

  async function fetchNotes(): Promise<NoteListItem[]> {
    const filtered = Boolean(query.trim() || tagFilter);
    const list = filtered ? await api.searchNotes(query, tagFilter || undefined) : await api.listNotes();
    if (!filtered) {
      const set = new Set<string>();
      list.forEach((n) => n.tags.forEach((t) => set.add(t)));
      knownTags = Array.from(set).sort();
    }
    const sorted = [...list];
    if (sortBy === "updated") sorted.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at.localeCompare(a.updated_at));
    if (sortBy === "created") sorted.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.created_at.localeCompare(a.created_at));
    if (sortBy === "title") sorted.sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.title.localeCompare(b.title, "zh"));
    return sorted;
  }

  async function refreshNotes(): Promise<void> {
    if (locked) return;
    notes = await fetchNotes();
    render();
  }

  function allTags(): string[] {
    const set = new Set<string>(knownTags);
    notes.forEach((n) => n.tags.forEach((t) => set.add(t)));
    return Array.from(set).sort();
  }

  function render(): void {
    if (locked) return;
    if (tab === "notes") renderNotes();
    if (tab === "schedule") renderSchedule();
    if (tab === "calendar") renderCalendar();
    if (tab === "countdown") renderCountdowns();
  }

  function renderNotes(): void {
    const tags = allTags();
    const tagChips = tags.length
      ? `<div class="tag-row"><button class="chip ${tagFilter === "" ? "on" : ""}" data-tag="">全部</button>${tags
          .map((t) => `<button class="chip ${tagFilter === t ? "on" : ""}" data-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>`)
          .join("")}</div>`
      : "";
    const cards = notes.length
      ? notes
          .map((n) => {
            const c = NOTE_COLORS.find((x) => x.key === n.color) || NOTE_COLORS[0];
            return `<article class="note-item ${n.visible ? "" : "is-hidden"}" data-id="${escapeHtml(n.id)}" style="--note-accent:${c.light.accent}">
              <span class="note-dot" style="background:${c.light.paper};border-color:${c.light.accent}"></span>
              <div class="note-main" data-act="open">
                <div class="note-head">
                  <strong>${escapeHtml(n.title)}</strong>
                  ${n.pinned ? `<span class="pill">置顶</span>` : ""}
                  ${n.visible ? "" : `<span class="pill muted">隐藏</span>`}
                  ${n.remind_at ? `<span class="pill">${iconSvg("clock", 11)} ${formatDateTime(n.remind_at)}</span>` : ""}
                </div>
                <div class="note-sub">${escapeHtml(n.preview || "（空）")}</div>
                <div class="note-meta">
                  <span>${formatRelative(n.updated_at)}</span>
                  <span>${n.word_count} 字</span>
                  ${n.tags.map((t) => `<button class="tag" data-act="tag" data-tag="${escapeHtml(t)}">#${escapeHtml(t)}</button>`).join("")}
                </div>
              </div>
              <div class="note-actions">
                <button class="icon-btn" data-act="toggle-visible" title="${n.visible ? "隐藏" : "显示"}" aria-label="${escapeHtml(n.title)}：${n.visible ? "隐藏便签" : "显示便签"}">${iconSvg("eye", 14)}</button>
                <button class="icon-btn ${n.pinned ? "active" : ""}" data-act="toggle-pin" title="置顶" aria-label="${escapeHtml(n.title)}：置顶" aria-pressed="${n.pinned ? "true" : "false"}">${iconSvg("pin", 14)}</button>
                <button class="icon-btn danger" data-act="delete" title="删除" aria-label="删除便签 ${escapeHtml(n.title)}">${iconSvg("trash", 14)}</button>
              </div>
            </article>`;
          })
          .join("")
      : `<div class="empty"><div class="empty-title">没有找到便签</div><div class="empty-sub">换个关键词，或者新建一张。</div></div>`;

    content.innerHTML = `
      <header class="topbar">
        <div>
          <h1>便签</h1>
          <p class="sub">共 ${notes.length} 张，文件在本机</p>
        </div>
        <div class="toolbar">
          <div class="search-box">${iconSvg("search", 14)}<input type="search" id="note-search" placeholder="搜索标题、正文、标签" value="${escapeHtml(query)}" /></div>
          <select id="note-sort" title="排序">
            <option value="updated" ${sortBy === "updated" ? "selected" : ""}>最近更新</option>
            <option value="created" ${sortBy === "created" ? "selected" : ""}>创建时间</option>
            <option value="title" ${sortBy === "title" ? "selected" : ""}>标题</option>
          </select>
          <select id="note-template" title="模板新建">
            <option value="">空白新建</option>
            <option value="meeting">会议纪要</option>
            <option value="todo">待办清单</option>
            <option value="shopping">购物清单</option>
            <option value="week">周计划</option>
          </select>
          <button class="btn" data-act="show-all">显示全部</button>
          <button class="btn" data-act="hide-all">隐藏全部</button>
        </div>
      </header>
      ${tagChips}
      <div class="list">${cards}</div>`;
  }

  function reminderGroups(): { title: string; items: { n: NoteListItem; date: Date }[] }[] {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today.getTime() + 86400000);
    const weekEnd = new Date(today.getTime() + 7 * 86400000);
    const groups: Record<string, { n: NoteListItem; date: Date }[]> = { overdue: [], today: [], soon: [], later: [] };
    for (const n of notes) {
      if (!n.remind_at) continue;
      const d = new Date(n.remind_at);
      if (isNaN(d.getTime())) continue;
      if (d < today && !n.reminded) groups.overdue.push({ n, date: d });
      else if (d >= today && d < tomorrow) groups.today.push({ n, date: d });
      else if (d >= tomorrow && d < weekEnd) groups.soon.push({ n, date: d });
      else if (d >= weekEnd) groups.later.push({ n, date: d });
    }
    return [
      { title: "已过期", items: groups.overdue },
      { title: "今天", items: groups.today },
      { title: "未来 7 天", items: groups.soon },
      { title: "更晚", items: groups.later },
    ].filter((g) => g.items.length > 0);
  }

  function renderSchedule(): void {
    const groups = reminderGroups();
    const html = groups.length
      ? groups
          .map(
            (g) => `<section class="sched-group"><h2>${g.title} <span class="count">${g.items.length}</span></h2>
              ${g.items
                .map(
                  ({ n, date }) => `<article class="sched-item ${n.reminded ? "done" : ""}" data-id="${escapeHtml(n.id)}">
                    <div class="sched-time">${formatDateTime(date.toISOString())}</div>
                    <div class="sched-main" data-act="open"><strong>${escapeHtml(n.title)}</strong><span>${escapeHtml(n.preview || "（空）")}</span></div>
                    ${n.reminded ? `<span class="pill muted">已提醒</span>` : `<button class="btn btn-sm" data-act="open">打开</button>`}
                  </article>`,
                )
                .join("")}
            </section>`,
          )
          .join("")
      : `<div class="empty"><div class="empty-title">还没有提醒</div><div class="empty-sub">打开一张便签，在右上角 ⋯ 菜单里设置提醒时间。</div></div>`;
    content.innerHTML = `<header class="topbar"><div><h1>日程</h1><p class="sub">按提醒时间排列</p></div></header>${html}`;
  }

  function dayKey(iso: string | null | undefined): string {
    if (!iso) return "";
    const d = new Date(iso);
    return isNaN(d.getTime()) ? "" : localDateStr(d);
  }

  function renderCalendar(): void {
    const year = calMonth.getFullYear();
    const month = calMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // 周一开头
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const todayStr = localDateStr(new Date());

    const marks: Record<string, { notes: NoteListItem[]; cds: CountdownDto[] }> = {};
    const addMark = (key: string, n?: NoteListItem, c?: CountdownDto) => {
      if (!key) return;
      marks[key] = marks[key] || { notes: [], cds: [] };
      if (n) marks[key].notes.push(n);
      if (c) marks[key].cds.push(c);
    };
    for (const n of notes) {
      addMark(dayKey(n.created_at), n);
      addMark(dayKey(n.remind_at), n);
    }
    for (const c of countdowns) addMark(c.date, undefined, c);

    let cells = "";
    for (let i = 0; i < startOffset; i++) cells += `<div class="cal-cell blank"></div>`;
    for (let d = 1; d <= daysInMonth; d++) {
      const key = localDateStr(new Date(year, month, d));
      const m = marks[key];
      const dots = m
        ? `${m.notes.length ? `<span class="dot note"></span>` : ""}${m.cds.length ? `<span class="dot cd"></span>` : ""}`
        : "";
      cells += `<button class="cal-cell ${key === todayStr ? "today" : ""} ${key === selectedDate ? "selected" : ""}" data-date="${key}">
        <span class="cal-num">${d}</span><span class="cal-dots">${dots}</span>
        ${m ? `<span class="cal-count">${m.notes.length + m.cds.length}</span>` : ""}
      </button>`;
    }

    const selNotes = notes.filter((n) => dayKey(n.created_at) === selectedDate || dayKey(n.remind_at) === selectedDate);
    const selCds = countdowns.filter((c) => c.date === selectedDate);
    const detail = `
      <div class="cal-detail">
        <div class="cal-detail-head">
          <h3>${selectedDate}</h3>
          <button class="btn btn-primary btn-sm" data-act="new-on-date">${iconSvg("plus", 13)} 这一天新建便签</button>
        </div>
        ${selCds.map((c) => `<div class="cal-entry"><span class="note-dot" style="background:${(NOTE_COLORS.find((x) => x.key === c.color) || NOTE_COLORS[0]).light.paper}"></span><span>倒计时：${escapeHtml(c.title)}</span></div>`).join("")}
        ${selNotes.map((n) => `<div class="cal-entry" data-id="${escapeHtml(n.id)}"><span class="note-dot" style="background:${(NOTE_COLORS.find((x) => x.key === n.color) || NOTE_COLORS[0]).light.paper}"></span><span data-act="open">${escapeHtml(n.title)}</span>${n.remind_at ? `<span class="pill">${formatDateTime(n.remind_at)}</span>` : ""}</div>`).join("")}
        ${!selNotes.length && !selCds.length ? `<div class="muted-line">这一天没有记录</div>` : ""}
      </div>`;

    content.innerHTML = `
      <header class="topbar">
        <div><h1>日历</h1><p class="sub">便签、提醒和倒计时按日期归在一起</p></div>
        <div class="toolbar">
          <button class="btn" data-act="prev-month">‹ 上月</button>
          <button class="btn" data-act="today">今天</button>
          <button class="btn" data-act="next-month">下月 ›</button>
        </div>
      </header>
      <div class="cal-wrap">
        <div class="cal-card">
          <div class="cal-month">${year} 年 ${month + 1} 月</div>
          <div class="cal-week">${["一", "二", "三", "四", "五", "六", "日"].map((w) => `<span>${w}</span>`).join("")}</div>
          <div class="cal-grid">${cells}</div>
        </div>
        ${detail}
      </div>`;
  }

  function countdownText(c: CountdownDto): { big: string; small: string } {
    if (c.days > 0) return { big: String(c.days), small: "天后" };
    if (c.days === 0) return { big: "今天", small: "就是今天" };
    return { big: String(-c.days), small: "天前" };
  }

  function renderCountdowns(): void {
    const cards = countdowns.length
      ? countdowns
          .map((c) => {
            const col = NOTE_COLORS.find((x) => x.key === c.color) || NOTE_COLORS[0];
            const t = countdownText(c);
            return `<article class="cd-item" data-id="${escapeHtml(c.id)}">
              <div class="cd-badge" style="background:${col.light.paper};color:${col.light.ink}">
                <b>${t.big}</b><span>${t.small}</span>
              </div>
              <div class="cd-info">
                <strong>${escapeHtml(c.title)}</strong>
                <span>${c.date} · ${c.mode === "elapsed" ? "已过天数" : "倒数天数"}${c.repeat === "yearly" ? " · 每年重复" : ""}${c.on_desktop ? " · 已贴到桌面" : ""}</span>
              </div>
              <div class="note-actions">
                <button class="btn btn-sm" data-act="pin-desktop">${c.on_desktop ? "取消桌面" : "贴到桌面"}</button>
                <button class="btn btn-sm" data-act="edit-cd">编辑</button>
                <button class="icon-btn danger" data-act="delete-cd" title="删除" aria-label="删除倒计时 ${escapeHtml(c.title)}">${iconSvg("trash", 14)}</button>
              </div>
            </article>`;
          })
          .join("")
      : `<div class="empty"><div class="empty-title">还没有倒计时</div><div class="empty-sub">记下考试、生日、纪念日，看看还有多少天或者已经过了多少天。</div></div>`;
    content.innerHTML = `
      <header class="topbar">
        <div><h1>倒计时</h1><p class="sub">倒数或正数天数，可以贴到桌面</p></div>
        <div class="toolbar"><button class="btn btn-primary" data-act="new-cd">${iconSvg("plus", 14)} 新建倒计时</button></div>
      </header>
      <div class="cd-list">${cards}</div>`;
  }

  function openCountdownDialog(existing?: CountdownDto): void {
    const wrap = document.createElement("div");
    wrap.className = "modal-mask";
    const title = existing?.title || "";
    const date = existing?.date || localDateStr(new Date());
    const mode = existing?.mode || "countdown";
    const color = existing?.color || "pink";
    const onDesktop = existing?.on_desktop || false;
    const repeat = existing?.repeat || "none";
    wrap.innerHTML = `
      <div class="modal-box modal-form" role="dialog" aria-modal="true">
        <h3>${existing ? "编辑倒计时" : "新建倒计时"}</h3>
        <label>标题<input type="text" class="in-title" value="${escapeHtml(title)}" placeholder="例如：春节、考试" /></label>
        <label>目标日期<input type="date" class="in-date" value="${date}" /></label>
        <label>模式
          <select class="in-mode">
            <option value="countdown" ${mode === "countdown" ? "selected" : ""}>倒数（还有多少天）</option>
            <option value="elapsed" ${mode === "elapsed" ? "selected" : ""}>正数（已经过了多少天）</option>
          </select>
        </label>
        <label>重复
          <select class="in-repeat">
            <option value="none" ${repeat === "none" ? "selected" : ""}>不重复</option>
            <option value="yearly" ${repeat === "yearly" ? "selected" : ""}>每年重复（生日、纪念日）</option>
          </select>
        </label>
        <div class="field-row"><span>颜色</span><div class="swatches">${NOTE_COLORS.map(
          (c) => `<button type="button" class="swatch ${c.key === color ? "on" : ""}" data-cd-color="${c.key}" style="background:${c.light.paper}"></button>`,
        ).join("")}</div></div>
        <label class="check"><input type="checkbox" class="in-desktop" ${onDesktop ? "checked" : ""} /> 同时贴到桌面</label>
        <div class="modal-actions">
          <button class="btn" data-v="cancel">取消</button>
          <button class="btn btn-primary" data-v="save">保存</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    let picked = color;
    const close = bindModalDialog(wrap, { initialFocus: ".in-title" });
    wrap.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (t === wrap || t.dataset.v === "cancel") return close();
      const sw = t.closest("[data-cd-color]") as HTMLElement | null;
      if (sw) {
        picked = sw.dataset.cdColor || "pink";
        wrap.querySelectorAll(".swatch").forEach((x) => x.classList.toggle("on", x === sw));
        return;
      }
      if (t.dataset.v === "save") {
        const titleVal = (wrap.querySelector(".in-title") as HTMLInputElement).value.trim();
        const dateVal = (wrap.querySelector(".in-date") as HTMLInputElement).value;
        const modeVal = (wrap.querySelector(".in-mode") as HTMLSelectElement).value;
        const repeatVal = (wrap.querySelector(".in-repeat") as HTMLSelectElement).value;
        const desk = (wrap.querySelector(".in-desktop") as HTMLInputElement).checked;
        if (!titleVal) {
          toast("标题不能为空");
          return;
        }
        void api
          .saveCountdown({ id: existing?.id || null, title: titleVal, date: dateVal, mode: modeVal, color: picked, on_desktop: desk, repeat: repeatVal })
          .then(async () => {
            close();
            countdowns = await api.listCountdowns();
            render();
          })
          .catch((err) => toast(String(err)));
      }
    });
  }

  async function createNoteOnDate(date: string): Promise<void> {
    try {
      const dto = await api.createNote({});
      const remind = new Date(`${date}T09:00:00`);
      await api.updateNoteMeta(dto.id, { remind_at: remind.toISOString() });
      toast("已新建便签并设为当天 09:00 提醒");
      await api.openNote(dto.id);
      notes = await fetchNotes();
      render();
    } catch (e) {
      toast(String(e));
    }
  }

  // 事件委托
  root.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const nav = t.closest(".nav-item") as HTMLElement | null;
    if (nav?.dataset.tab) {
      setTab(nav.dataset.tab as Tab);
      return;
    }
    const actEl = t.closest("[data-act]") as HTMLElement | null;
    const act = actEl?.dataset.act;
    const article = t.closest("[data-id]") as HTMLElement | null;
    const id = article?.dataset.id || "";

    if (act === "settings") {
      void api.openSettings();
      return;
    }
    if (act === "new-note") {
      void api.createNote({}).then(() => refreshNotes()).catch((err) => toast(String(err)));
      return;
    }
    if (act === "show-all") {
      void api.showAllNotes().then(refreshNotes);
      return;
    }
    if (act === "hide-all") {
      void api.hideAllNotes().then(refreshNotes);
      return;
    }
    const chip = t.closest("[data-tag]") as HTMLElement | null;
    if (chip && tab === "notes" && !act) {
      tagFilter = chip.dataset.tag || "";
      void refreshNotes();
      return;
    }
    if (act === "open" && id) {
      void api.openNote(id);
      return;
    }
    if (act === "tag" && id) {
      const tag = actEl?.dataset.tag || "";
      tagFilter = tag;
      query = "";
      void refreshNotes();
      return;
    }
    if (act === "toggle-visible" && id) {
      const n = notes.find((x) => x.id === id);
      if (!n) return;
      void api.updateNoteMeta(id, { visible: !n.visible }).then(refreshNotes);
      return;
    }
    if (act === "toggle-pin" && id) {
      const n = notes.find((x) => x.id === id);
      if (!n) return;
      void api.updateNoteMeta(id, { pinned: !n.pinned }).then(refreshNotes);
      return;
    }
    if (act === "delete" && id) {
      void (async () => {
        const ok = await modalConfirm({ title: "删除便签", message: "文件会移到系统回收站，可以从回收站还原。", confirmText: "删除", danger: true });
        if (!ok) return;
        try {
          await api.deleteNote(id);
          await refreshNotes();
        } catch (err) {
          toast(String(err));
        }
      })();
      return;
    }
    if (act === "prev-month") {
      calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1);
      render();
      return;
    }
    if (act === "next-month") {
      calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1);
      render();
      return;
    }
    if (act === "today") {
      const now = new Date();
      calMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      selectedDate = localDateStr(now);
      render();
      return;
    }
    const dateBtn = t.closest("[data-date]") as HTMLElement | null;
    if (dateBtn?.dataset.date) {
      selectedDate = dateBtn.dataset.date;
      render();
      return;
    }
    if (act === "new-on-date") {
      void createNoteOnDate(selectedDate);
      return;
    }
    if (act === "new-cd") {
      openCountdownDialog();
      return;
    }
    if (act === "pin-desktop" && id) {
      const c = countdowns.find((x) => x.id === id);
      if (!c) return;
      void api.setCountdownDesktop(id, !c.on_desktop).then(async () => {
        countdowns = await api.listCountdowns();
        render();
      });
      return;
    }
    if (act === "edit-cd" && id) {
      const c = countdowns.find((x) => x.id === id);
      if (c) openCountdownDialog(c);
      return;
    }
    if (act === "delete-cd" && id) {
      void (async () => {
        const ok = await modalConfirm({ title: "删除倒计时", message: "删除后不可恢复。", confirmText: "删除", danger: true });
        if (!ok) return;
        await api.deleteCountdown(id);
        countdowns = await api.listCountdowns();
        render();
      })();
      return;
    }
  });

  root.addEventListener("input", (e) => {
    const t = e.target as HTMLElement;
    if (t.id === "note-search") {
      query = (t as HTMLInputElement).value;
      window.clearTimeout((t as any)._timer);
      (t as any)._timer = window.setTimeout(() => void refreshNotes(), 180);
    }
  });

  root.addEventListener("change", (e) => {
    const t = e.target as HTMLElement;
    if (t.id === "note-sort") {
      sortBy = (t as HTMLSelectElement).value as typeof sortBy;
      void refreshNotes();
    }
    if (t.id === "note-template") {
      const tpl = (t as HTMLSelectElement).value;
      (t as HTMLSelectElement).value = "";
      void api.createNote({ template: tpl || undefined }).then(() => refreshNotes()).catch((err) => toast(String(err)));
    }
  });

  lockBtnUnlock();
  function lockBtnUnlock(): void {
    const btn = $(".lock-btn", root);
    const err = $(".lock-err", root);
    const tryUnlock = async () => {
      const ok = await api.unlock(lockInput.value);
      if (ok) {
        await loadAll();
      } else {
        err.textContent = "密码不对";
        lockInput.select();
      }
    };
    btn.addEventListener("click", () => void tryUnlock());
    lockInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") void tryUnlock();
    });
  }

  await onEvent("notes-changed", () => void refreshNotes());
  await onEvent("note-saved", () => void refreshNotes());
  await onEvent("countdowns-changed", async () => {
    countdowns = await api.listCountdowns();
    if (tab === "countdown" || tab === "calendar") render();
  });
  await onEvent("reminders-fired", () => void refreshNotes());
  await onEvent("locked", () => {
    locked = true;
    lockScreen.classList.remove("hidden");
    lockInput.value = "";
    setTimeout(() => lockInput.focus(), 60);
  });
  await onEvent("unlocked", () => void loadAll());
  await onEvent("settings-changed", (s: Settings) => {
    settings = s;
    applyAppTheme(s.theme);
  });
  await onEvent("switch-tab", (t: string) => {
    if (["notes", "schedule", "calendar", "countdown"].includes(t)) setTab(t as Tab);
  });

  await loadAll();
  if (!locked) {
    const pending = await api.takeManagerTab();
    if (pending && ["notes", "schedule", "calendar", "countdown"].includes(pending)) {
      setTab(pending as Tab);
    } else {
      setTab("notes");
    }
  }
  await windowReady(label);
}
