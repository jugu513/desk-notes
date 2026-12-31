import "./styles.css";
import { getRoute } from "./env";
import { api } from "./api";
import { mountNote } from "./note";
import { mountManager } from "./manager";
import { mountSettings } from "./settings";
import { mountCountdown } from "./countdown";
import { mountQuick } from "./quick";

async function main(): Promise<void> {
  const root = document.getElementById("app")!;
  const route = getRoute();
  document.documentElement.classList.add(`view-${route.view}`);
  if (route.view === "quick") {
    await mountQuick(root);
  } else if (route.view === "note") {
    if (!route.id) {
      const list = await api.listNotes();
      if (list[0]) {
        route.id = list[0].id;
      } else {
        const dto = await api.createNote({ content: "# 新便签\n" });
        route.id = dto.id;
      }
      route.label = `note-${route.id}`;
    }
    await mountNote(root, route.id, route.label);
  } else if (route.view === "countdown") {
    if (!route.id) {
      const list = await api.listCountdowns();
      route.id = list[0]?.id || "";
      route.label = `countdown-${route.id}`;
    }
    await mountCountdown(root, route.id, route.label);
  } else if (route.view === "settings") {
    await mountSettings(root, route.label);
  } else {
    await mountManager(root, route.label);
  }
}

main().catch((err) => {
  console.error(err);
  const root = document.getElementById("app");
  if (root) {
    root.innerHTML = `<div style="padding:24px;font-family:sans-serif"><h2>启动出错</h2><pre style="white-space:pre-wrap">${String(err)}</pre></div>`;
  }
});
