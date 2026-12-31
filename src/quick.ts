import { api, onEvent } from "./api";
import { isTauri } from "./env";
import { toast } from "./ui";

/** 快速记录小窗：Ctrl+Alt+Q 呼出，Enter 保存成新便签，Shift+Enter 换行，Esc 关闭。 */
export async function mountQuick(root: HTMLElement): Promise<void> {
  root.innerHTML = `
    <div class="quick-shell">
      <div class="quick-card">
        <textarea class="quick-input" placeholder="随手记一笔… Enter 保存为新便签，Shift+Enter 换行" spellcheck="false"></textarea>
        <div class="quick-foot">
          <span class="quick-hint">Enter 保存 · Shift+Enter 换行 · Esc 关闭</span>
          <button class="btn btn-primary btn-sm quick-save">保存</button>
        </div>
      </div>
    </div>`;

  const input = root.querySelector(".quick-input") as HTMLTextAreaElement;
  const saveBtn = root.querySelector(".quick-save") as HTMLButtonElement;

  async function close(): Promise<void> {
    input.value = "";
    if (isTauri) {
      await api.quickClose().catch(() => undefined);
    } else {
      toast("快速记录已关闭（浏览器预览）");
    }
  }

  async function save(): Promise<void> {
    const text = input.value.trim();
    if (!text) {
      await close();
      return;
    }
    saveBtn.disabled = true;
    try {
      await api.quickSave(text);
      input.value = "";
      if (isTauri) {
        await api.quickClose().catch(() => undefined);
      } else {
        toast("已保存为新便签");
      }
    } catch (e) {
      toast(String(e));
    } finally {
      saveBtn.disabled = false;
      input.focus();
    }
  }

  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      void save();
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      void close();
    }
  });
  saveBtn.addEventListener("click", () => void save());

  await onEvent("quick-shown", () => {
    input.value = "";
    setTimeout(() => input.focus(), 30);
  });
  window.addEventListener("focus", () => input.focus());
  window.setTimeout(() => input.focus(), 30);
}
