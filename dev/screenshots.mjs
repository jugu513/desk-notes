#!/usr/bin/env node
// 生成 README 用的界面截图：先 npm run build，再跑本脚本。
import { spawn } from "node:child_process";
import { join, dirname } from "node:path";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "docs", "screenshots");
const PORT = 4174;
const BASE = `http://127.0.0.1:${PORT}`;
const KEY = "notestick-mock-v1";

mkdirSync(OUT, { recursive: true });

async function waitServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(BASE + "/");
      if (r.ok) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("preview server not ready");
}

const server = spawn(join(ROOT, "node_modules/.bin/vite"), ["preview", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"], {
  cwd: ROOT,
  stdio: "ignore",
});

let browser;
try {
  await waitServer();
  browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/?view=manager`);
  await page.waitForSelector(".note-item");

  // 构造一组演示数据，只存在浏览器 localStorage 里
  await page.evaluate((key) => {
    const state = JSON.parse(localStorage.getItem(key));
    const now = Date.now();
    const iso = (msAgo) => new Date(now - msAgo).toISOString();
    const mk = (id, content, opts) => {
      const lines = content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const first = (lines[0] || "").replace(/^#+\s*/, "").trim();
      const preview = lines.slice(1).join(" ").replace(/[*_`#>]/g, "").replace(/!\[|\]\(/g, " ").replace(/\s+/g, " ").trim();
      const tags = (content.match(/#[\u4e00-\u9fa5A-Za-z0-9_]+/g) || []).map((t) => t.slice(1));
      return {
        id,
        content,
        title: first,
        preview: preview.slice(0, 100),
        created_at: iso(opts.createdAgo ?? 86400000),
        updated_at: iso(opts.updatedAgo ?? 600000),
        color: opts.color || "yellow",
        pinned: !!opts.pinned,
        opacity: 0.94,
        font_size: 15,
        tags: opts.tags || tags,
        remind_at: opts.remindAt || null,
        reminded: false,
        visible: true,
        collapsed: false,
        window: null,
        word_count: Array.from(content).filter((c) => !/\s/.test(c)).length,
      };
    };
    const notes = {};
    const add = (n) => (notes[n.id] = n);
    add(
      mk(
        "20261231-091500",
        "# 周一同步\n\n- 时间：周一 10:00\n- 参会：产品、设计、前端\n\n## 结论\n\n1. 首页改版先做灰度\n2. 便签贴 0.1 本周发版\n\n## 待办\n\n- [ ] 整理反馈清单\n- [ ] 补一版深色截图",
        { color: "yellow", pinned: true, tags: ["工作"], updatedAgo: 120000, remindAt: new Date(now + 2 * 3600 * 1000).toISOString() },
      ),
    );
    add(
      mk(
        "20261230-180000",
        "# 本周待办\n\n- [x] 备份数据目录\n- [ ] 给便签换雾蓝配色\n- [ ] 给倒计时设个提醒\n- [ ] 清理下载文件夹",
        { color: "blue", tags: ["工作", "本周"], updatedAgo: 3600000 },
      ),
    );
    add(
      mk(
        "20261229-211000",
        "# 读书摘抄\n\n> 把每天要做的事写下来，比记在脑子里省力得多。\n\n- 一次只做一件\n- 做完再开新便签\n- 周末翻一遍旧便签",
        { color: "green", tags: ["读书"], updatedAgo: 7200000 },
      ),
    );
    add(
      mk(
        "20261228-093000",
        "# 买菜清单\n\n- [ ] 番茄\n- [ ] 鸡蛋\n- [ ] 青菜\n- [ ] 牛奶",
        { color: "pink", tags: ["生活"], updatedAgo: 9000000 },
      ),
    );
    add(
      mk(
        "20261226-150000",
        "# 年度计划\n\n- 每月读完两本书\n- 每周跑三次步\n- 把桌面收拾干净",
        { color: "orange", tags: ["生活", "计划"], updatedAgo: 86000000 },
      ),
    );
    state.notes = notes;
    state.countdowns = [
      { id: "cd-newyear", title: "新年", date: "2027-01-01", mode: "countdown", color: "pink", on_desktop: false, window: null, created_at: iso(86400000), days: 1 },
      { id: "cd-spring", title: "春节", date: "2027-02-06", mode: "countdown", color: "orange", on_desktop: false, window: null, created_at: iso(86400000), days: 37 },
      { id: "cd-work", title: "入职纪念日", date: "2025-07-01", mode: "elapsed", color: "blue", on_desktop: false, window: null, created_at: iso(86400000), days: -548 },
    ];
    state.settings.theme = "light";
    localStorage.setItem(key, JSON.stringify(state));
  }, KEY);

  await page.reload();
  await page.waitForSelector(".note-item");
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(OUT, "01-manager.png") });

  await page.click('.nav-item[data-tab="calendar"]');
  await page.waitForSelector(".cal-grid");
  await page.waitForTimeout(250);
  await page.screenshot({ path: join(OUT, "02-calendar.png") });

  await page.click('.nav-item[data-tab="countdown"]');
  await page.waitForSelector(".cd-item");
  await page.waitForTimeout(250);
  await page.screenshot({ path: join(OUT, "03-countdown.png") });

  await page.click('.nav-item[data-tab="notes"]');
  await page.waitForSelector(".note-item");
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key));
    s.settings.theme = "dark";
    localStorage.setItem(key, JSON.stringify(s));
  }, KEY);
  await page.reload();
  await page.waitForSelector(".note-item");
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(OUT, "04-dark.png") });
  await page.evaluate((key) => {
    const s = JSON.parse(localStorage.getItem(key));
    s.settings.theme = "light";
    localStorage.setItem(key, JSON.stringify(s));
  }, KEY);

  // 便签窗口：编辑态 + 预览态
  const note = await ctx.newPage();
  await note.setViewportSize({ width: 320, height: 360 });
  await note.goto(`${BASE}/?view=note&id=20261231-091500`);
  await note.waitForSelector(".editor");
  await note.waitForTimeout(350);
  await note.screenshot({ path: join(OUT, "05-note.png"), omitBackground: true });
  await note.click('[data-act="preview"]');
  await note.waitForSelector(".preview:not(.hidden)");
  await note.waitForTimeout(300);
  await note.screenshot({ path: join(OUT, "06-note-preview.png"), omitBackground: true });
  await note.click('[data-act="menu"]');
  await note.waitForSelector(".note-menu:not(.hidden)");
  await note.waitForTimeout(250);
  await note.screenshot({ path: join(OUT, "07-note-menu.png"), omitBackground: true });
  await note.close();

  // 设置窗口
  const settings = await ctx.newPage();
  await settings.setViewportSize({ width: 820, height: 640 });
  await settings.goto(`${BASE}/?view=settings`);
  await settings.waitForSelector(".panel");
  await settings.waitForTimeout(300);
  await settings.screenshot({ path: join(OUT, "08-settings.png") });
  await settings.click('.nav-item[data-tab="data"]');
  await settings.waitForSelector(".usage-grid");
  await settings.waitForTimeout(300);
  await settings.screenshot({ path: join(OUT, "09-settings-data.png") });
  await settings.close();

  console.log("截图已生成：docs/screenshots");
} finally {
  if (browser) await browser.close();
  server.kill();
}
