#!/usr/bin/env node
// 自检：版本一致、文件齐全、文档口径。零依赖，离线可跑。
import { readFileSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let failed = 0;
const ok = (msg) => console.log(`  ok  ${msg}`);
const bad = (msg) => {
  failed++;
  console.error(`FAIL  ${msg}`);
};
const check = (cond, msg) => (cond ? ok(msg) : bad(msg));

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

// 版本号一致
const pkg = JSON.parse(read("package.json"));
const conf = JSON.parse(read("src-tauri/tauri.conf.json"));
const cargo = read("src-tauri/Cargo.toml");
const cargoVer = (cargo.match(/^version\s*=\s*"([^"]+)"/m) || [])[1];
const configVer = (read("src/config.ts").match(/APP_VERSION\s*=\s*"([^"]+)"/) || [])[1];
check(pkg.version === conf.version && conf.version === cargoVer && cargoVer === configVer, `版本号一致 ${pkg.version}`);

// 必备文件
const files = [
  "index.html",
  "src/main.ts",
  "src/note.ts",
  "src/manager.ts",
  "src/settings.ts",
  "src/countdown.ts",
  "src/quick.ts",
  "src-tauri/src/lib.rs",
  "src-tauri/src/ai.rs",
  "src-tauri/src/dsl.rs",
  "src-tauri/src/store.rs",
  "src-tauri/tauri.conf.json",
  "src-tauri/capabilities/default.json",
  "src-tauri/icons/icon.ico",
  "src-tauri/icons/icon.png",
  "README.md",
  "README.en.md",
  "LICENSE",
  "docs/FAQ.md",
  "docs/screenshots/01-manager.png",
  "assets/support-wechat.png",
  "assets/support-alipay.jpg",
  "THIRD-PARTY-NOTICES.md",
  "dev/make_icons.py",
];
for (const f of files) check(existsSync(join(root, f)) && statSync(join(root, f)).size > 0, `文件存在 ${f}`);

// README 结构
const readme = read("README.md");
for (const h of ["## 下载", "## 功能", "## 怎么用", "## 数据在哪里", "## 求打赏", "## 许可"]) {
  check(readme.includes(h), `README 有 ${h}`);
}
const readmeEn = read("README.en.md");
for (const h of ["## Download", "## Features", "## Data", "## Tip jar", "## License"]) {
  check(readmeEn.includes(h), `README.en 有 ${h}`);
}

// 求打赏文案只出现固定两句
check(readme.includes("如果它帮到你，可以请我喝杯奶茶。"), "README 打赏文案");
check(readmeEn.includes("If it helps, you can buy me a milk tea."), "README.en 打赏文案");
check(readme.includes("support-wechat.png") && readme.includes("support-alipay.jpg"), "README 两张收款码");
check(!/支持作者|赞助|捐赠/.test(readme), "README 不出现「支持作者 / 赞助 / 捐赠」");

// 对外文档不提程序副本
for (const f of ["README.md", "README.en.md", "docs/FAQ.md"]) {
  const t = read(f);
  check(!/程序副本|备份程序本体|LOCALAPPDATA.*Programs|Programs\\便签贴|Programs\/便签贴/.test(t), `${f} 不提程序副本`);
}

// AI 智能增强：内置星火免费模型，三档模式，纯文本；文档写明用法与限制
check(readme.includes("AI 智能增强") && readme.includes("星火"), "README 写明 AI 智能增强");
check(readme.includes("快速") && readme.includes("精准"), "README 写明快速 / 精准模式");
check(read("docs/FAQ.md").includes("AI 智能增强"), "FAQ 有 AI 智能增强说明");
check(readmeEn.includes("AI 智能增强"), "README.en 写明 AI 智能增强");
const aiRs = read("src-tauri/src/ai.rs");
check(aiRs.includes("spark-api-open.xf-yun.com"), "AI 内置接口是星火");
check(aiRs.includes("BUILTIN_KEY_BYTES"), "AI 内置密钥存在");
check(aiRs.includes("is_builtin") && aiRs.includes("effective_key") && aiRs.includes("effective_model"), "AI 自定义接口必须自带密钥和模型");
check(aiRs.includes("wrap_data") && aiRs.includes("<data>"), "AI 用户数据用 data 标签隔离");
check(aiRs.includes("choose_with") && aiRs.includes("run_choose"), "AI 严格选项选择存在");
check(aiRs.includes("plan_with_validate") && aiRs.includes("run_plan_checked"), "AI 计划校验轮询重试存在");
const storeRs = read("src-tauri/src/store.rs");
check(storeRs.includes("ai-history.json"), "操作记录持久化 ai-history.json");
check(storeRs.includes("为了安全，AI 智能增强接口地址请使用 https://"), "接口地址只允许 https 或本机调试地址");
const mockTs = read("src/mock.ts");
check(mockTs.includes("为了安全，AI 智能增强接口地址请使用 https://"), "mock 同步接口地址校验");
check(mockTs.includes("notestick-mock-broken-v1"), "mock 损坏数据备份键存在");
check(mockTs.includes("这条记录已经撤回过了"), "mock 重复撤回报错一致");
const commandsRs = read("src-tauri/src/commands.rs");
check(commandsRs.includes("ai_quick_note"), "快速整理命令存在");
check(commandsRs.includes("ai_history_undo"), "操作记录撤回命令存在");
check(commandsRs.includes("这条记录已经撤回过了"), "重复撤回返回错误");
check(commandsRs.includes("wrap_data") && commandsRs.includes("DATA_DECL"), "提示词用户数据隔离已接入");
check(commandsRs.includes("choose_attempts + 1"), "快速整理轮数含选项尝试次数");
const uiTs = read("src/ui.ts");
check(uiTs.includes("bindModalDialog") && uiTs.includes("Escape"), "模态弹窗 Esc 关闭 helper 存在");
check(uiTs.includes("getClientRects") && uiTs.includes("aria-labelledby") && uiTs.includes("data-autofocus"), "模态弹窗焦点陷阱、标题关联与自动聚焦存在");
check(mockTs.includes("自定义接口地址时必须填写自己的 API 密钥") && mockTs.includes("自定义接口地址时请填写模型名"), "mock 自定义接口缺密钥/模型报错与 Rust 一致");
check(mockTs.includes("热键不能为空"), "mock 空热键报错与 Rust 一致");
check(mockTs.includes("TextEncoder"), "mock 数据占用按字节统计");
check(read("src/note.ts").includes("指令已修改，请重新生成计划"), "AI 修改指令后旧计划作废提示存在");
check(read("index.html").includes('rel="icon" href="data:,"'), "index.html 内联 favicon 避免 404");
const managerTs = read("src/manager.ts");
check(managerTs.includes("aria-label") && managerTs.includes("aria-pressed"), "管理窗口图标按钮带 aria-label / aria-pressed");
const configTs = read("src/config.ts");
check(configTs.includes("焦点陷阱") && configTs.includes("串行") && configTs.includes("8 秒超时"), "更新日志包含本次修复摘要");
check(readme.includes("http://localhost") && readme.includes("https://"), "README 写明 AI 接口地址安全要求");
check(readme.includes("留痕") && readme.includes("撤回") && readme.includes("操作记录"), "README 写明操作留痕与撤回");
check(readme.includes("快速整理"), "README 写明快速整理");
check(readme.includes("检查通过") && readme.includes("需确认"), "README 写明检查通过 / 需确认");
check(readme.includes("界面预览") && readme.includes("<details>"), "README 有界面预览与折叠 FAQ");
check(readme.includes("img.shields.io"), "README 有徽章");
check(read("src-tauri/src/dsl.rs").includes("parse_plan"), "便签 DSL 解析存在");
for (const f of ["README.md", "README.en.md", "docs/FAQ.md"]) {
  const t = read(f);
  check(!t.includes("AI 整理") && !t.includes("设置 → AI 打开"), `${f} 统一使用 AI 智能增强 文案`);
  check(!t.includes("一键智能整理"), `${f} 统一使用 快速整理`);
}
const noteTs = read("src/note.ts");
check(noteTs.includes("快速整理") && noteTs.includes("检查通过") && noteTs.includes("需确认"), "前端使用快速整理与检查通过 / 需确认");
check(noteTs.includes("AI 智能增强未开启，请先到设置里开启"), "前端未开启提示统一");
check(aiRs.includes("AI 智能增强未开启，请先到设置里开启") && commandsRs.includes("AI 智能增强未开启，请先到设置里开启"), "Rust 未开启提示统一");
check(mockTs.includes("AI 智能增强未开启，请先到设置里开启") && mockTs.includes("快速整理"), "mock 同步未开启提示与快速整理");
const css = read("src/styles.css");
check(css.includes("--font-mono") && css.includes("--radius-sm: 6px") && css.includes("--shadow-modal") && css.includes(":focus-visible"), "共享样式变量与焦点样式存在");

// 桌面端路径
check(conf.identifier === "com.notestick.app", "identifier 固定");
check(conf.bundle.active === false, "bundle.active = false（绿色 exe）");

if (failed) {
  console.error(`\n${failed} 项未通过`);
  process.exit(1);
}
console.log("\n全部通过");
