#!/usr/bin/env node
// 浏览器 mock 交互测试：先 npm run build，再跑本脚本。
import { spawn } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 4173;
const BASE = `http://127.0.0.1:${PORT}`;

let failed = 0;
const pass = (m) => console.log(`  ok  ${m}`);
const fail = (m) => {
  failed++;
  console.error(`FAIL  ${m}`);
};
function check(cond, msg) {
  cond ? pass(msg) : fail(msg);
}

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
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 } });
  const errors = [];
  const attach = (page, name) => {
    page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(`${name} console: ${m.text()}`);
    });
  };

  // 1. 管理窗口
  const page = await ctx.newPage();
  attach(page, "manager");
  await page.goto(`${BASE}/?view=manager`);
  await page.waitForSelector(".note-item");
  check((await page.locator(".note-item strong").first().textContent()) === "欢迎使用便签贴", "管理窗口加载示例便签");
  const eyeLabel = await page.locator('.note-item [data-act="toggle-visible"]').first().getAttribute("aria-label");
  check(!!eyeLabel && eyeLabel.includes("欢迎使用便签贴"), "显示/隐藏图标按钮 aria-label 包含便签名称");
  const pinBtn = page.locator('.note-item [data-act="toggle-pin"]').first();
  check(!!(await pinBtn.getAttribute("aria-label")) && (await pinBtn.getAttribute("aria-pressed")) === "true", "置顶图标按钮带 aria-label 与 aria-pressed");
  const delLabel = await page.locator('.note-item [data-act="delete"]').first().getAttribute("aria-label");
  check(!!delLabel && delLabel.includes("欢迎使用便签贴"), "删除图标按钮 aria-label 包含便签名称");

  // 新建便签（mock 关闭弹窗，直接看列表）
  await page.evaluate(() => localStorage.setItem("notestick-mock-no-popup", "1"));
  await page.click('[data-act="new-note"]');
  await page.waitForTimeout(350);
  await page.reload();
  await page.waitForSelector(".note-item");
  check((await page.locator(".note-item").count()) >= 2, "新建便签后列表增加");

  const noteId = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("notestick-mock-v1"));
    return Object.values(s.notes).find((n) => n.content === "")?.id;
  });
  check(!!noteId, "新建便签已写入本地数据");

  // 2. 便签窗口：编辑、保存、Markdown 预览、颜色、标签、提醒
  const note = await ctx.newPage();
  attach(note, "note");
  await note.goto(`${BASE}/?view=note&id=${encodeURIComponent(noteId)}`);
  await note.waitForSelector(".editor");
  await note.fill(".editor", "# 测试便签\n\n- [x] 已完成\n**粗体** 内容");
  await note.waitForTimeout(500);
  check((await note.locator(".foot-count").textContent()).includes("字"), "字数统计显示");

  await note.keyboard.press("Control+e");
  await note.waitForSelector(".preview:not(.hidden)");
  check((await note.locator(".preview h1").textContent()) === "测试便签", "Markdown 标题渲染");
  check(await note.locator('.preview input.task-box[type="checkbox"]').isChecked(), "任务列表勾选框渲染");
  check((await note.locator(".preview strong").textContent()) === "粗体", "粗体渲染");
  await note.keyboard.press("Control+e");
  await note.waitForSelector(".editor:not(.hidden)");

  await note.click('[data-act="menu"]');
  await note.waitForSelector(".note-menu:not(.hidden)");
  await note.click('.note-menu [data-color="blue"]');
  await note.waitForTimeout(150);
  const rgb = await note.evaluate(() => document.querySelector(".note-shell").style.getPropertyValue("--paper-rgb"));
  check(rgb === "214, 235, 255", "切换贴纸颜色生效");

  await note.fill(".menu-tags", "工作，测试");
  await note.click('.note-menu [data-act="tags-save"]');
  await note.waitForTimeout(150);
  const saved = await note.evaluate((id) => JSON.parse(localStorage.getItem("notestick-mock-v1")).notes[id], noteId);
  check(saved.color === "blue", "颜色写入元信息");
  check(saved.tags.includes("工作") && saved.tags.includes("测试"), "标签写入元信息");

  const remindLocal = await note.evaluate(() => {
    const d = new Date(Date.now() + 2 * 3600 * 1000);
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  });
  await note.fill(".menu-remind", remindLocal);
  await note.click('.note-menu [data-act="remind-set"]');
  await note.waitForTimeout(150);
  const afterRemind = await note.evaluate((id) => JSON.parse(localStorage.getItem("notestick-mock-v1")).notes[id], noteId);
  check(!!afterRemind.remind_at, "设置提醒写入元信息");
  check((await note.locator(".note-remind-badge").getAttribute("class")).indexOf("hidden") === -1, "便签显示提醒标记");

  await note.close();

  // 2.5 历史版本、AI 智能增强、快速记录
  const note2 = await ctx.newPage();
  attach(note2, "note2");
  await note2.goto(`${BASE}/?view=note&id=${encodeURIComponent(noteId)}`);
  await note2.waitForSelector(".editor");
  await note2.fill(".editor", "# 测试便签\n\n**粗体** 内容\n\n- [ ] 写周报\n- [ ] 订机票");
  await note2.waitForTimeout(500);
  await note2.click('[data-act="menu"]');
  await note2.waitForSelector(".note-menu:not(.hidden)");
  await note2.click('.note-menu [data-act="history"]');
  await note2.waitForSelector(".hist-box");
  check((await note2.locator(".hist-row").count()) >= 1, "历史版本弹窗列出旧版本");
  const histLabel = await note2.locator(".hist-box").getAttribute("aria-labelledby");
  check(!!histLabel && (await note2.evaluate((id) => document.getElementById(id)?.textContent, histLabel)) === "历史版本", "历史版本弹窗 aria-labelledby 关联标题");
  await note2.click(".hist-row button");
  await note2.waitForFunction(() => document.querySelectorAll(".modal-mask").length === 2);
  check((await note2.locator(".modal-mask").count()) === 2, "历史版本恢复弹出嵌套确认框");
  await note2.keyboard.press("Escape");
  await note2.waitForTimeout(120);
  check((await note2.locator(".hist-box").count()) === 1 && (await note2.locator(".modal-mask").count()) === 1, "Esc 只关闭最上层确认框，历史版本弹窗保留");
  await note2.click('.hist-box [data-v="close"]');

  await note2.click('[data-act="menu"]');
  await note2.waitForSelector(".note-menu:not(.hidden)");
  check((await note2.locator('.note-menu [data-act="ai"]').textContent()) === "AI 智能增强", "便签菜单显示 AI 智能增强");
  await note2.click('.note-menu [data-act="ai"]');
  await note2.waitForSelector(".ai-box");
  check((await note2.locator(".ai-box h3").textContent()) === "AI 智能增强", "AI 智能增强弹窗标题");
  check((await note2.locator('.ai-box[role="dialog"][aria-modal="true"]').count()) === 1, "AI 智能增强弹窗带对话框语义");
  const aiLabel = await note2.locator(".ai-box").getAttribute("aria-labelledby");
  check(!!aiLabel && (await note2.evaluate((id) => document.getElementById(id)?.textContent, aiLabel)) === "AI 智能增强", "AI 智能增强弹窗 aria-labelledby 关联标题");
  check(((await note2.locator(".ai-box .panel-sub").textContent()) || "").includes("只发送文字，不读图片"), "AI 智能增强弹窗说明简短平实");
  check((await note2.locator(".ai-input").getAttribute("placeholder")) === "输入要求，例如：提取待办", "AI 智能增强输入框占位符");
  check((await note2.locator(".ai-oneclick").textContent()) === "快速整理", "快速整理按钮文案");
  await note2.waitForSelector(".ai-history .hist-empty");
  check(((await note2.locator(".ai-history .hist-empty").textContent()) || "") === "还没有操作记录。", "操作记录为空提示");
  await note2.waitForTimeout(100);
  check(await note2.evaluate(() => document.activeElement?.classList.contains("ai-input")), "AI 智能增强弹窗打开聚焦输入框");
  let trapped = true;
  for (let i = 0; i < 12; i++) {
    await note2.keyboard.press(i % 4 === 3 ? "Shift+Tab" : "Tab");
    if (!(await note2.evaluate(() => !!document.activeElement?.closest(".ai-box")))) trapped = false;
  }
  check(trapped, "Tab / Shift+Tab 焦点限制在弹窗内循环");
  await note2.evaluate(() => document.activeElement && document.activeElement.blur());
  await note2.keyboard.press("Tab");
  check(await note2.evaluate(() => !!document.activeElement?.closest(".ai-box")), "焦点逃逸到 body 后 Tab 回到弹窗内");
  await note2.keyboard.press("Escape");
  await note2.waitForTimeout(120);
  check((await note2.locator(".ai-box").count()) === 0, "AI 智能增强弹窗按 Esc 关闭");
  await note2.click('[data-act="menu"]');
  await note2.waitForSelector(".note-menu:not(.hidden)");
  await note2.click('.note-menu [data-act="ai"]');
  await note2.waitForSelector(".ai-box");
  const beforeAi = await note2.inputValue(".editor");
  await note2.fill(".ai-input", "提取待办");
  await note2.click(".ai-generate");
  await note2.waitForSelector(".ai-plan-wrap:not(.hidden)");
  const planText = (await note2.locator(".ai-plan").textContent()) || "";
  check(planText.includes("append"), "AI 智能增强生成 DSL 计划");
  const reviewText = (await note2.locator(".ai-review").textContent()) || "";
  check(reviewText.includes("检查通过") || reviewText.includes("需确认"), "AI 智能增强显示检查结果状态");
  await note2.click(".ai-confirm");
  await note2.waitForSelector(".ai-result:not(.hidden)");
  await note2.waitForTimeout(350);
  check((await note2.locator(".ai-plan-wrap").getAttribute("class")).includes("hidden"), "执行成功后隐藏计划区");
  check(await note2.locator(".ai-confirm").isDisabled(), "执行成功后确认按钮保持禁用");
  const appended = await note2.inputValue(".editor");
  check(appended.includes("- [ ]"), "AI 智能增强确认执行后编辑器包含待办");
  await note2.waitForSelector(".ai-hist-row");
  check((await note2.locator(".ai-hist-row").count()) >= 1, "AI 执行后操作记录出现条目");
  check(((await note2.locator(".ai-hist-row").first().textContent()) || "").includes("可撤回"), "操作记录显示可撤回");
  await note2.click(".ai-hist-row .ai-undo");
  await note2.waitForTimeout(400);
  check((await note2.inputValue(".editor")) === beforeAi, "撤回后便签内容恢复");
  check(((await note2.locator(".ai-hist-row").first().textContent()) || "").includes("已撤回"), "撤回后记录标记已撤回");
  check((await note2.locator(".ai-hist-row").first().locator(".ai-undo").count()) === 0, "已撤回记录不再提供撤回按钮");

  await note2.click(".ai-oneclick");
  await note2.waitForTimeout(450);
  const quickAiContent = await note2.inputValue(".editor");
  check(quickAiContent !== beforeAi && quickAiContent.length > beforeAi.length, "快速整理追加内容");
  check(((await note2.locator(".ai-result").textContent()) || "").includes("已按「"), "快速整理显示整理结果");
  await note2.waitForSelector(".ai-hist-row .ai-undo");
  check(((await note2.locator(".ai-hist-row").first().textContent()) || "").includes("快速整理"), "快速整理写入操作记录");
  const quickRounds = await note2.evaluate(() => JSON.parse(localStorage.getItem("notestick-mock-v1")).aiHistory[0]?.rounds);
  check(quickRounds === 2, "快速整理记录轮数=选项 1 次+内容生成 1 次");
  await note2.click(".ai-hist-row .ai-undo");
  await note2.waitForTimeout(400);
  check((await note2.inputValue(".editor")) === beforeAi, "快速整理可撤回");

  await note2.fill(".ai-input", "提取待办");
  await note2.click(".ai-generate");
  await note2.waitForSelector(".ai-plan-wrap:not(.hidden)");
  check(await note2.locator(".ai-confirm").isEnabled(), "生成计划后可确认执行");
  const beforeStale = await note2.inputValue(".editor");
  await note2.fill(".ai-input", "把文件整理到 文档 文件夹");
  await note2.waitForTimeout(120);
  check((await note2.locator(".ai-plan-wrap").getAttribute("class")).includes("hidden"), "修改指令后旧计划隐藏");
  check(await note2.locator(".ai-confirm").isDisabled(), "修改指令后确认执行禁用");
  check(((await note2.locator(".ai-review").textContent()) || "").includes("指令已修改，请重新生成计划"), "修改指令后提示重新生成计划");
  await note2.evaluate(() => document.querySelector(".ai-confirm")?.click());
  await note2.waitForTimeout(300);
  check((await note2.inputValue(".editor")) === beforeStale, "旧计划不会被执行");
  await note2.click('[data-ai-quick="summary"]');
  await note2.waitForSelector(".ai-plan-wrap:not(.hidden)");
  check(await note2.locator(".ai-confirm").isEnabled(), "快捷指令按钮仍可直接生成可确认计划");
  await note2.click('.ai-box [data-v="close"]');
  await note2.waitForTimeout(100);
  await note2.close();

  const quick = await ctx.newPage();
  attach(quick, "quick");
  await quick.goto(`${BASE}/?view=quick`);
  await quick.waitForSelector(".quick-input");
  await quick.fill(".quick-input", "快速记一条：买牛奶");
  const beforeQuick = await quick.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("notestick-mock-v1")).notes).length);
  await quick.press(".quick-input", "Enter");
  await quick.waitForTimeout(350);
  const quickState = await quick.evaluate(() => JSON.parse(localStorage.getItem("notestick-mock-v1")));
  check(Object.keys(quickState.notes).length === beforeQuick + 1, "快速记录保存成新便签");
  check(Object.values(quickState.notes).some((n) => n.content === "快速记一条：买牛奶"), "快速记录内容写入便签");
  check(quickState.quickClosed === true, "快速记录保存后关闭小窗");
  await quick.close();

  // 3. 管理窗口：搜索、标签筛选、日程、日历、倒计时
  await page.reload();
  await page.waitForSelector(".note-item");
  check((await page.locator(".note-item").count()) === 3, "管理窗口显示三张便签");
  check((await page.locator(".tag-row .chip").allTextContents()).includes("工作"), "标签筛选条出现");

  await page.fill("#note-search", "粗体");
  await page.waitForTimeout(400);
  check((await page.locator(".note-item").count()) === 1, "全文搜索命中正文");
  await page.fill("#note-search", "");
  await page.waitForTimeout(400);

  await page.click('.tag-row .chip:has-text("工作")');
  await page.waitForTimeout(350);
  check((await page.locator(".note-item").count()) === 1, "标签筛选生效");
  await page.click('.tag-row .chip:has-text("全部")');
  await page.waitForTimeout(300);

  await page.click('.nav-item[data-tab="schedule"]');
  await page.waitForSelector(".sched-item");
  check((await page.locator(".sched-item strong").first().textContent()) === "测试便签", "日程页显示提醒便签");

  await page.click('.nav-item[data-tab="calendar"]');
  await page.waitForSelector(".cal-grid");
  check((await page.locator(".cal-grid .cal-cell:not(.blank)").count()) >= 28, "日历渲染当月格子");
  await page.click(".cal-cell.today");
  await page.waitForTimeout(100);
  const beforeCount = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("notestick-mock-v1")).notes).length);
  await page.click('[data-act="new-on-date"]');
  await page.waitForTimeout(500);
  const afterCount = await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("notestick-mock-v1")).notes).length);
  check(afterCount === beforeCount + 1, "日历点日期新建便签");

  await page.click('.nav-item[data-tab="countdown"]');
  await page.waitForSelector(".cd-list");
  await page.click('[data-act="new-cd"]');
  await page.waitForSelector(".modal-form");
  await page.fill(".in-title", "春节");
  await page.fill(".in-date", "2027-02-06");
  await page.selectOption(".in-repeat", "yearly");
  await page.click('.modal-form [data-v="save"]');
  await page.waitForTimeout(300);
  check((await page.locator(".cd-item strong").allTextContents()).includes("春节"), "新建倒计时");
  const cdState = await page.evaluate(() => JSON.parse(localStorage.getItem("notestick-mock-v1")).countdowns);
  check(cdState.some((c) => c.title === "春节" && c.repeat === "yearly"), "倒计时可设为每年重复");

  // 4. 设置窗口
  const settings = await ctx.newPage();
  attach(settings, "settings");
  await settings.goto(`${BASE}/?view=settings`);
  await settings.waitForSelector(".panel");
  await settings.fill("#hk-new", "");
  await settings.click("#save-hotkeys");
  await settings.waitForTimeout(200);
  check(((await settings.locator("#app-toast").textContent()) || "").includes("热键不能为空"), "设置页空热键报错");
  const hotkeyAfterEmpty = await settings.evaluate(() => JSON.parse(localStorage.getItem("notestick-mock-v1")).settings.hotkey_new);
  check(hotkeyAfterEmpty === "Ctrl+Alt+N", "空热键未写入设置");
  await settings.click('.nav-item[data-tab="appearance"]');
  await settings.waitForSelector("#theme-seg");
  await settings.click('[data-theme="dark"]');
  await settings.waitForTimeout(200);
  check((await settings.evaluate(() => document.documentElement.dataset.theme)) === "dark", "切换深色主题");
  await settings.click('[data-theme="light"]');
  await settings.waitForTimeout(200);

  await settings.click('.nav-item[data-tab="data"]');
  await settings.waitForSelector(".usage-grid");
  check((await settings.locator(".path-list code").first().textContent()).includes("便签贴"), "数据页显示路径");
  await settings.click("#backup-now");
  await settings.waitForTimeout(200);

  await settings.click('.nav-item[data-tab="ai"]');
  await settings.waitForSelector("#ai-model");
  check((await settings.locator('.nav-item[data-tab="ai"]').textContent()).includes("AI 智能增强"), "设置页签名为 AI 智能增强");
  check((await settings.locator("#save-ai").textContent()) === "保存设置", "设置页保存按钮文案");
  check(((await settings.locator(".switch-row b").first().textContent()) || "") === "启用", "设置页启用开关文案");
  await settings.click('[data-ai-mode="precise"]');
  await settings.fill("#ai-model", "my-model");
  await settings.fill("#ai-key", "sk-test");
  await settings.click("#save-ai");
  await settings.waitForTimeout(250);
  const aiSaved = await settings.evaluate(() => JSON.parse(localStorage.getItem("notestick-mock-v1")).settings.ai);
  check(aiSaved.model === "my-model" && aiSaved.api_key === "sk-test", "保存 AI 智能增强设置");
  check(aiSaved.mode === "precise", "AI 智能增强模式保存为精准");

  await settings.fill("#ai-base", "http://example.com/v1");
  await settings.click("#save-ai");
  await settings.waitForTimeout(200);
  check(((await settings.locator("#app-toast").textContent()) || "").includes("为了安全"), "设置页拒绝明文 http 接口地址");
  let aiAfterBad = await settings.evaluate(() => JSON.parse(localStorage.getItem("notestick-mock-v1")).settings.ai);
  check(aiAfterBad.base_url === "", "非法 http 接口地址未写入设置");
  await settings.fill("#ai-base", "ftp://example.com/v1");
  await settings.click("#save-ai");
  await settings.waitForTimeout(200);
  check(((await settings.locator("#app-toast").textContent()) || "").includes("为了安全"), "设置页拒绝非法协议接口地址");
  aiAfterBad = await settings.evaluate(() => JSON.parse(localStorage.getItem("notestick-mock-v1")).settings.ai);
  check(aiAfterBad.base_url === "", "非法协议接口地址未写入设置");
  await settings.fill("#ai-base", "https://example.com/v1");
  await settings.click("#save-ai");
  await settings.waitForTimeout(250);
  let aiBaseSaved = await settings.evaluate(() => JSON.parse(localStorage.getItem("notestick-mock-v1")).settings.ai);
  check(aiBaseSaved.base_url === "https://example.com/v1", "设置页可保存 https 接口地址");
  await settings.fill("#ai-base", "http://localhost:8080/v1/");
  await settings.click("#save-ai");
  await settings.waitForTimeout(250);
  aiBaseSaved = await settings.evaluate(() => JSON.parse(localStorage.getItem("notestick-mock-v1")).settings.ai);
  check(aiBaseSaved.base_url === "http://localhost:8080/v1", "设置页可保存本机 localhost 接口地址并去掉末尾斜杠");

  await settings.fill("#ai-base", "");
  await settings.fill("#ai-model", "");
  await settings.fill("#ai-key", "");
  await settings.click('[data-ai-mode="standard"]');
  await settings.click("#save-ai");
  await settings.waitForTimeout(250);
  const aiStandard = await settings.evaluate(() => JSON.parse(localStorage.getItem("notestick-mock-v1")).settings.ai);
  check(aiStandard.mode === "standard" && aiStandard.base_url === "", "AI 智能增强模式切回标准并清空接口地址");

  await settings.fill("#ai-base", "https://example.com/v1");
  await settings.fill("#ai-model", "my-model");
  await settings.fill("#ai-key", "");
  await settings.click("#save-ai");
  await settings.waitForTimeout(200);
  check(((await settings.locator("#app-toast").textContent()) || "").includes("必须填写自己的 API 密钥"), "mock 自定义接口缺密钥报错");
  let aiMissing = await settings.evaluate(() => JSON.parse(localStorage.getItem("notestick-mock-v1")).settings.ai);
  check(aiMissing.base_url === "", "缺密钥时自定义接口未写入设置");
  await settings.fill("#ai-key", "sk-test");
  await settings.fill("#ai-model", "");
  await settings.click("#save-ai");
  await settings.waitForTimeout(200);
  check(((await settings.locator("#app-toast").textContent()) || "").includes("请填写模型名"), "mock 自定义接口缺模型报错");
  aiMissing = await settings.evaluate(() => JSON.parse(localStorage.getItem("notestick-mock-v1")).settings.ai);
  check(aiMissing.base_url === "" && aiMissing.model === "", "缺模型时自定义接口未写入设置");
  await settings.fill("#ai-base", "");
  await settings.fill("#ai-model", "");
  await settings.fill("#ai-key", "");
  await settings.click("#save-ai");
  await settings.waitForTimeout(200);

  await settings.click('.nav-item[data-tab="about"]');
  await settings.waitForSelector(".qr-row img");
  await settings
    .waitForFunction(
      () => Array.from(document.querySelectorAll(".qr-row img")).every((i) => i.complete && i.naturalWidth > 0),
      { timeout: 5000 },
    )
    .catch(() => {});
  const imgOk = await settings.evaluate(() => Array.from(document.querySelectorAll(".qr-row img")).every((i) => i.complete && i.naturalWidth > 0));
  check(imgOk, "关于页收款码加载");
  check((await settings.locator(".log-item").count()) >= 1, "关于页更新日志");

  // 5. 应用锁
  await settings.click('.nav-item[data-tab="data"]');
  await settings.waitForSelector("#lock-pw");
  await settings.fill("#lock-pw", "1234");
  await settings.click("#enable-lock");
  await settings.waitForSelector(".lock-screen:not(.hidden)");
  check(true, "启用应用锁后立即锁定");
  await settings.fill(".lock-input", "0000");
  await settings.click(".lock-btn");
  await settings.waitForTimeout(150);
  check((await settings.locator(".lock-err").textContent()) === "密码不对", "错误密码被拒绝");
  await settings.fill(".lock-input", "1234");
  await settings.click(".lock-btn");
  await settings.waitForSelector(".lock-screen.hidden", { state: "attached" });
  await settings.waitForTimeout(300);
  await settings.click('.nav-item[data-tab="data"]');
  await settings.waitForSelector("#disable-lock");
  await settings.click("#disable-lock");
  await settings.waitForTimeout(250);
  const lockDisabled = await settings.evaluate(() => JSON.parse(localStorage.getItem("notestick-mock-v1")).settings.lock.enabled === false);
  check(lockDisabled, "关闭应用锁");

  // 5.5 mock 本地状态容错：缺字段与损坏数据
  const resilient = await ctx.newPage();
  attach(resilient, "resilient");
  await resilient.goto(`${BASE}/?view=manager`);
  await resilient.waitForSelector(".note-item");
  await resilient.evaluate(() => {
    localStorage.setItem(
      "notestick-mock-v1",
      JSON.stringify({
        notes: { "20261231-200000": { content: "缺字段便签" } },
        settings: {},
        countdowns: [{ id: "cd-bad", title: "缺字段倒计时" }],
        history: "broken",
        aiHistory: {},
      }),
    );
  });
  await resilient.reload();
  await resilient.waitForSelector(".note-item");
  check(((await resilient.locator(".note-item strong").first().textContent()) || "").includes("缺字段便签"), "缺字段便签规范化后正常显示");
  await resilient.click('.nav-item[data-tab="countdown"]');
  await resilient.waitForSelector(".cd-item");
  check(((await resilient.locator(".cd-item strong").first().textContent()) || "") === "缺字段倒计时", "缺字段倒计时规范化后正常显示");

  await resilient.evaluate(() => {
    localStorage.setItem("notestick-mock-v1", "{broken json");
    localStorage.removeItem("notestick-mock-broken-v1");
  });
  await resilient.reload();
  await resilient.waitForSelector(".note-item");
  check(((await resilient.locator(".note-item strong").first().textContent()) || "") === "欢迎使用便签贴", "损坏 localStorage 后回退示例便签");
  const brokenBackup = await resilient.evaluate(() => localStorage.getItem("notestick-mock-broken-v1"));
  check(brokenBackup === "{broken json", "损坏数据备份到 notestick-mock-broken-v1");

  await resilient.evaluate(() => {
    localStorage.setItem("notestick-mock-v1", "[1,2,3]");
    localStorage.removeItem("notestick-mock-broken-v1");
  });
  await resilient.reload();
  await resilient.waitForSelector(".note-item");
  const nonObjectBackup = await resilient.evaluate(() => localStorage.getItem("notestick-mock-broken-v1"));
  check(nonObjectBackup === "[1,2,3]", "顶层非对象也备份原始值");
  check(((await resilient.locator(".note-item strong").first().textContent()) || "") === "欢迎使用便签贴", "顶层非对象回退示例便签");
  await resilient.close();

  // 6. 控制台错误
  check(errors.length === 0, `页面无报错${errors.length ? "：" + errors.slice(0, 5).join(" | ") : ""}`);
} catch (e) {
  fail(String(e && e.stack ? e.stack : e));
} finally {
  if (browser) await browser.close();
  server.kill();
}

console.log(failed ? `\n${failed} 项未通过` : "\n全部通过");
process.exit(failed ? 1 : 0);
