export const APP_NAME = "便签贴";
export const APP_VERSION = "0.1.0";

export const GITHUB_REPO = "jugu513/desk-notes";
export const RELEASES_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
export const RELEASES_PAGE = `https://github.com/${GITHUB_REPO}/releases`;

export const OTHER_WORKS: { name: string; url: string }[] = [
  { name: "桌面日程", url: "https://github.com/jugu513/desk-calendar" },
  { name: "桌面整理", url: "https://github.com/jugu513/desk-tidy" },
  { name: "快捷启动", url: "https://github.com/jugu513/desk-launch" },
  { name: "桌面时钟", url: "https://github.com/jugu513/desk-clock" },
  { name: "北风 · 离线阅读器", url: "https://github.com/jugu513/beifeng-reader" },
  { name: "纸鸢 · 离线阅读器", url: "https://github.com/jugu513/Paper-Kites" },
  { name: "微信读书个人版", url: "https://github.com/jugu513/weread-personal" },
];

export const CHANGELOG: { version: string; date: string; items: string[] }[] = [
  {
    version: "0.1.0",
    date: "2027-01-01",
    items: [
      "便签窗口：无边框、置顶、半透明、7 种颜色、贴边收起",
      "Markdown 编辑与预览（Ctrl+E），自动保存为 .md",
      "快速记录小窗（Ctrl+Alt+Q），Enter 存成新便签",
      "历史版本：每次保存前留一份旧内容，最多 10 份，可恢复；外部编辑器改 .md 自动同步",
      "托盘菜单、全局热键、开机自启",
      "管理窗口：搜索、标签、日程、日历、倒计时（支持每年重复）",
      "AI 整理：便签总结要点或提取待办，默认内置免费模型，可换自己的接口",
      "提醒通知、图片粘贴、模板、导入导出、自动备份、应用锁",
    ],
  },
];
