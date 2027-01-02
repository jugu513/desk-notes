export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function $(sel: string, root: ParentNode = document): HTMLElement {
  const el = root.querySelector(sel);
  if (!el) throw new Error(`missing element: ${sel}`);
  return el as HTMLElement;
}

export function $all(sel: string, root: ParentNode = document): HTMLElement[] {
  return Array.from(root.querySelectorAll(sel)) as HTMLElement[];
}

export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number): (...args: A) => void {
  let timer: number | undefined;
  return (...args: A) => {
    if (timer) window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), ms);
  };
}

let toastTimer: number | undefined;
export function toast(message: string, ms = 2200): void {
  let node = document.getElementById("app-toast");
  if (!node) {
    node = document.createElement("div");
    node.id = "app-toast";
    document.body.appendChild(node);
  }
  node.textContent = message;
  node.classList.add("show");
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => node?.classList.remove("show"), ms);
}

const FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const dialogStack: HTMLElement[] = [];
let dialogTitleSeq = 0;

function visibleFocusable(mask: HTMLElement): HTMLElement[] {
  return $all(FOCUSABLE_SELECTOR, mask).filter((el) => el.getClientRects().length > 0 && !(el as HTMLButtonElement).disabled && el.tabIndex >= 0);
}

function ensureDialogLabelledBy(mask: HTMLElement): void {
  for (const dialog of $all('[role="dialog"]', mask)) {
    if (dialog.hasAttribute("aria-label") || dialog.hasAttribute("aria-labelledby")) continue;
    const heading = dialog.querySelector("h2, h3") as HTMLElement | null;
    if (!heading) continue;
    let id = heading.id;
    if (!id) {
      do {
        id = `modal-title-${++dialogTitleSeq}`;
      } while (document.getElementById(id));
      heading.id = id;
    }
    dialog.setAttribute("aria-labelledby", id);
  }
}

/** 自定义模态框通用行为：Esc 关闭、焦点陷阱、标题关联、打开时聚焦（data-autofocus 优先）、关闭后还原焦点并移除监听。 */
export function bindModalDialog(mask: HTMLElement, opts: { onClose?: () => void; initialFocus?: string } = {}): () => void {
  ensureDialogLabelledBy(mask);
  const prevFocus = document.activeElement as HTMLElement | null;
  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    document.removeEventListener("keydown", onKey, true);
    const idx = dialogStack.lastIndexOf(mask);
    if (idx >= 0) dialogStack.splice(idx, 1);
    if (mask.isConnected) mask.remove();
    opts.onClose?.();
    if (prevFocus && prevFocus.isConnected && typeof prevFocus.focus === "function") prevFocus.focus();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (dialogStack[dialogStack.length - 1] !== mask) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (e.key !== "Tab") return;
    const items = visibleFocusable(mask);
    if (!items.length) {
      e.preventDefault();
      const box = mask.querySelector(".modal-box") as HTMLElement | null;
      if (box) {
        if (!box.hasAttribute("tabindex")) box.setAttribute("tabindex", "-1");
        box.focus();
      }
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement as HTMLElement | null;
    const idx = active ? items.indexOf(active) : -1;
    if (e.shiftKey) {
      if (idx <= 0) {
        e.preventDefault();
        last.focus();
      }
    } else if (idx === -1 || idx === items.length - 1) {
      e.preventDefault();
      first.focus();
    }
  };
  document.addEventListener("keydown", onKey, true);
  dialogStack.push(mask);
  const pick = (el: HTMLElement | null): HTMLElement | null => (el && el.getClientRects().length > 0 ? el : null);
  const autoFocus = pick(mask.querySelector("[data-autofocus]") as HTMLElement | null);
  const initial = pick(opts.initialFocus ? (mask.querySelector(opts.initialFocus) as HTMLElement | null) : null);
  const target = autoFocus || initial || visibleFocusable(mask)[0] || (mask.querySelector(".modal-box") as HTMLElement | null);
  if (target) {
    if (!target.matches(FOCUSABLE_SELECTOR) && !target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    window.setTimeout(() => {
      if (!closed && mask.isConnected) target.focus();
    }, 30);
  }
  return close;
}

export function modalConfirm(opts: { title: string; message: string; confirmText?: string; cancelText?: string; danger?: boolean }): Promise<boolean> {
  return new Promise((resolve) => {
    const wrap = document.createElement("div");
    wrap.className = "modal-mask";
    wrap.innerHTML = `
      <div class="modal-box" role="dialog" aria-modal="true">
        <h3>${escapeHtml(opts.title)}</h3>
        <p>${escapeHtml(opts.message)}</p>
        <div class="modal-actions">
          <button class="btn" data-v="0">${escapeHtml(opts.cancelText || "取消")}</button>
          <button class="btn ${opts.danger ? "btn-danger" : "btn-primary"}" data-v="1">${escapeHtml(opts.confirmText || "确定")}</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    let resolved = false;
    let closeDialog: () => void = () => {};
    const done = (v: boolean) => {
      if (resolved) return;
      resolved = true;
      closeDialog();
      resolve(v);
    };
    closeDialog = bindModalDialog(wrap, {
      initialFocus: '[data-v="1"]',
      onClose: () => {
        if (resolved) return;
        resolved = true;
        resolve(false);
      },
    });
    wrap.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (t === wrap) done(false);
      const v = t.closest("[data-v]")?.getAttribute("data-v");
      if (v === "0") done(false);
      if (v === "1") done(true);
    });
  });
}

export function modalPrompt(opts: { title: string; value?: string; placeholder?: string; confirmText?: string }): Promise<string | null> {
  return new Promise((resolve) => {
    const wrap = document.createElement("div");
    wrap.className = "modal-mask";
    wrap.innerHTML = `
      <div class="modal-box" role="dialog" aria-modal="true">
        <h3>${escapeHtml(opts.title)}</h3>
        <input class="modal-input" type="text" value="${escapeHtml(opts.value || "")}" placeholder="${escapeHtml(opts.placeholder || "")}" />
        <div class="modal-actions">
          <button class="btn" data-v="0">取消</button>
          <button class="btn btn-primary" data-v="1">${escapeHtml(opts.confirmText || "确定")}</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    const input = wrap.querySelector("input") as HTMLInputElement;
    let resolved = false;
    let closeDialog: () => void = () => {};
    const done = (v: string | null) => {
      if (resolved) return;
      resolved = true;
      closeDialog();
      resolve(v);
    };
    closeDialog = bindModalDialog(wrap, {
      initialFocus: "input",
      onClose: () => {
        if (resolved) return;
        resolved = true;
        resolve(null);
      },
    });
    wrap.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      if (t === wrap) done(null);
      const v = t.closest("[data-v]")?.getAttribute("data-v");
      if (v === "0") done(null);
      if (v === "1") done(input.value);
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") done(input.value);
    });
    input.select();
  });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function formatRelative(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  const diff = Date.now() - d.getTime();
  if (diff < 60_000) return "刚刚";
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86400_000) return `${Math.floor(diff / 3600_000)} 小时前`;
  const p = (n: number) => String(n).padStart(2, "0");
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return sameYear
    ? `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
    : `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function localDateStr(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function toLocalInputValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function iconSvg(name: string, size = 16): string {
  const paths: Record<string, string> = {
    eye: '<path d="M1 8s2.5-4.5 7-4.5S15 8 15 8s-2.5 4.5-7 4.5S1 8 1 8Z"/><circle cx="8" cy="8" r="2.2"/>',
    edit: '<path d="M11.5 2.5l2 2L5 13H3v-2l8.5-8.5Z"/>',
    pin: '<path d="M9.5 1.5l5 5-1.8 1.8-1.2-.4-2.8 2.8.3 2.4-1.2 1.2-2.6-2.6L2 14.5l-1-1 2.8-3.2L1.2 7.7l1.2-1.2 2.4.3 2.8-2.8-.4-1.2L9.5 1.5Z"/>',
    more: '<circle cx="3" cy="8" r="1.3"/><circle cx="8" cy="8" r="1.3"/><circle cx="13" cy="8" r="1.3"/>',
    close: '<path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/>',
    clock: '<circle cx="8" cy="8" r="6"/><path d="M8 4.5V8l2.5 1.5"/>',
    search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L14 14"/>',
    plus: '<path d="M8 3v10M3 8h10"/>',
    gear: '<circle cx="8" cy="8" r="2.2"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M12.6 3.4l-1.4 1.4M4.8 11.2l-1.4 1.4"/>',
    trash: '<path d="M2.5 4.5h11M6 4.5V2.8h4v1.7M4 4.5l.7 9h6.6l.7-9"/>',
    calendar: '<rect x="2" y="3" width="12" height="11" rx="1.5"/><path d="M2 6.5h12M5.5 1.8v2.4M10.5 1.8v2.4"/>',
    note: '<path d="M3 2h10v8l-4 4H3V2Z"/><path d="M13 10H9v4"/>',
    hourglass: '<path d="M3.5 2h9M3.5 14h9M4.5 2c0 3 3.5 3.5 3.5 6s-3.5 3-3.5 6M11.5 2c0 3-3.5 3.5-3.5 6s3.5 3 3.5 6"/>',
    folder: '<path d="M1.8 4.2h4.4l1.2 1.5h6.8v7.5H1.8V4.2Z"/>',
  };
  return `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${paths[name] || ""}</svg>`;
}
