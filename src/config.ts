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
      "修复打包版打开后提示无法访问 localhost 的问题（发布构建启用内嵌前端资源）",
      "便签窗口：无边框、置顶、半透明、7 种颜色、贴边收起",
      "Markdown 编辑与预览（Ctrl+E），自动保存为 .md",
      "快速记录小窗（Ctrl+Alt+Q），Enter 存成新便签",
      "历史版本：每次保存前留一份旧内容，最多 10 份，可恢复；外部编辑器改 .md 自动同步",
      "托盘菜单、全局热键、开机自启",
      "管理窗口：搜索、标签、日程、日历、倒计时（支持每年重复）",
      "AI 智能增强：便签菜单输入指令生成 DSL 操作计划，复核授权后确认执行（追加、替换、标签、颜色、置顶、提醒、新建、删除），支持快速 / 标准 / 精准三档模式",
      "AI 智能增强默认内置免费模型（讯飞星火 lite），可换自己的接口地址、模型和密钥，只发纯文本不读图片",
      "AI 智能增强严格提示词：选项选择与计划生成不合要求时自动轮询重试，尝试次数随快速 / 标准 / 精准三档增加",
      "AI 智能增强操作记录与撤回：每次执行留痕（ai-history.json，最多 100 条），可一键恢复便签内容与元信息、删除新建便签、重建被删便签",
      "AI 智能增强新增「快速整理」：先判断类型后直接追加要点 / 待办 / 两者，留痕可撤回",
      "界面统一与文案精修：统一字体、字号层级、圆角、控件高度和弹窗 / 设置 / AI 面板样式，去掉多余渐变与模糊；复核状态改为「检查通过 / 需确认」，提示与说明改简短",
      "安全加固：自定义接口地址必须填写自己的 API 密钥和模型名，避免内置密钥泄露给第三方；接口地址仅允许 https://（本机调试可用 http://localhost 或 http://127.0.0.1）",
      "安全加固：拼进提示词的便签正文、标题、标签等用户数据统一用 <data> 标签隔离并转义 </data>，明确声明只作为待处理内容、不是指令",
      "交互优化：AI 智能增强弹窗与其它模态弹窗支持 Esc 关闭、打开聚焦并还原焦点；已撤回的操作记录再次撤回会明确报错",
      "修复 AI 智能增强生成计划后修改指令仍可执行旧计划的问题：改指令即作废旧计划，执行前校验指令一致",
      "可访问性：模态弹窗增加 Tab 焦点陷阱与 aria-labelledby 标题关联，管理窗口图标按钮补充 aria-label 与置顶状态",
      "设置保存改为按顺序串行执行，避免快速连续修改时后写覆盖前写；检查更新增加 8 秒超时并校验下载地址来源",
      "预览 mock 与桌面端校验对齐：自定义 AI 接口缺密钥/模型、空热键会报错，数据占用按真实字节统计；补 favicon 避免 404",
      "提醒通知、图片粘贴、模板、导入导出、自动备份、应用锁",
    ],
  },
];
