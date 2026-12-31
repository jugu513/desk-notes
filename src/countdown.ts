import { api, onEvent } from "./api";
import { applyAppTheme, applyNoteTheme } from "./theme";
import type { CountdownDto, Settings } from "./types";
import { $, debounce, iconSvg } from "./ui";
import { currentRect, onMoved, onResized, toWindowState, windowReady } from "./win";

function dayLabel(cd: CountdownDto): { big: string; small: string } {
  const n = cd.days;
  if (n > 0) return { big: String(n), small: "天后" };
  if (n === 0) return { big: "今天", small: "就是今天" };
  return { big: String(-n), small: "天前" };
}

export async function mountCountdown(root: HTMLElement, id: string, label: string): Promise<void> {
  let cd: CountdownDto | null = null;
  let settings: Settings | null = null;
  let programmatic = false;

  root.innerHTML = `
    <div class="cd-shell">
      <div class="cd-card" data-tauri-drag-region>
        <div class="cd-bar" data-tauri-drag-region>
          <span class="cd-title" data-tauri-drag-region></span>
          <button class="bar-btn" data-act="close" title="从桌面移除">${iconSvg("close", 13)}</button>
        </div>
        <div class="cd-main" data-tauri-drag-region>
          <div class="cd-big" data-tauri-drag-region></div>
          <div class="cd-side" data-tauri-drag-region>
            <div class="cd-small" data-tauri-drag-region></div>
            <div class="cd-date" data-tauri-drag-region></div>
          </div>
        </div>
      </div>
    </div>`;

  const shell = $(".cd-shell", root);
  const titleEl = $(".cd-title", root);
  const bigEl = $(".cd-big", root);
  const smallEl = $(".cd-small", root);
  const dateEl = $(".cd-date", root);

  function render(): void {
    if (!cd) return;
    applyAppTheme(settings?.theme || "system");
    applyNoteTheme(shell, cd.color, 0.95, settings?.theme || "system");
    titleEl.textContent = cd.title;
    const { big, small } = dayLabel(cd);
    bigEl.textContent = big;
    smallEl.textContent = small;
    dateEl.textContent = cd.date;
  }

  async function load(): Promise<void> {
    const [list, s] = await Promise.all([api.listCountdowns(), api.getSettings()]);
    settings = s;
    cd = list.find((c) => c.id === id) || null;
    if (!cd) {
      root.innerHTML = `<div class="cd-shell"><div class="cd-card"><div class="cd-main"><div class="cd-big">?</div></div></div></div>`;
      return;
    }
    render();
  }

  root.addEventListener("click", (e) => {
    const act = (e.target as HTMLElement).closest("[data-act]") as HTMLElement | null;
    if (act?.dataset.act === "close") {
      void api.setCountdownDesktop(id, false);
    }
  });

  await onEvent("countdowns-changed", () => void load());
  await onEvent("settings-changed", (s: Settings) => {
    settings = s;
    render();
  });

  const saveState = debounce(async () => {
    if (programmatic) return;
    const rect = await currentRect();
    if (!rect) return;
    await api.setCountdownWindowState(id, toWindowState(rect)).catch(() => {});
  }, 350);
  await onMoved(() => void saveState());
  await onResized(() => void saveState());

  await load();
  await windowReady(label);
  void programmatic;
}
