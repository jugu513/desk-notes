import MarkdownIt from "markdown-it";
import DOMPurify from "dompurify";

const md = new MarkdownIt({ html: false, linkify: true, breaks: true, typographer: false });

md.core.ruler.after("inline", "task_list", (state: any) => {
  const tokens = state.tokens;
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type !== "inline" || i < 2) continue;
    if (tokens[i - 1].type !== "paragraph_open" || tokens[i - 2].type !== "list_item_open") continue;
    const child = tok.children?.[0];
    if (!child || child.type !== "text") continue;
    const m = /^\[([ xX])\]\s+/.exec(child.content);
    if (!m) continue;
    child.content = child.content.slice(m[0].length);
    const cb = new state.Token("html_inline", "", 0);
    cb.content = `<input type="checkbox" class="task-box" disabled${m[1].toLowerCase() === "x" ? " checked" : ""}> `;
    tok.children.unshift(cb);
  }
});

export function renderMarkdown(text: string): string {
  const raw = md.render(text || "");
  return DOMPurify.sanitize(raw, { ADD_ATTR: ["checked", "disabled"] });
}
