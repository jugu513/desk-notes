use crate::models::{valid_color, NoteMeta, NoteMetaPatch, COLORS};
use crate::store::Store;
use chrono::{Duration, Local, SecondsFormat};

const KNOWN_OPS: [&str; 9] = [
    "append", "prepend", "replace", "tag", "color", "pin", "remind", "create", "delete",
];

/// 一行解析出来的操作。
#[derive(Debug, Clone, PartialEq)]
pub struct Op {
    pub line: usize,
    pub name: String,
    pub args: Vec<String>,
    pub opts: Vec<(String, String)>,
}

/// 执行结果：给界面展示的消息 + 需要后续处理的信息 + 撤回所需快照。
#[derive(Debug, Clone, Default)]
pub struct ApplyOutcome {
    pub messages: Vec<String>,
    pub created: Vec<String>,
    pub deleted: bool,
    pub content_changed: bool,
    pub meta_changed: bool,
    /// 应用前当前便签内容
    pub before_content: String,
    /// 应用前当前便签元信息
    pub before_meta: Option<NoteMeta>,
    /// 本次删除的便签内容（删除时的内容）
    pub deleted_content: Option<String>,
    /// 本次删除的便签元信息
    pub deleted_meta: Option<NoteMeta>,
}

#[derive(Debug, Clone, PartialEq)]
struct Token {
    value: String,
    quoted: bool,
}

fn is_op_name(name: &str) -> bool {
    let mut cs = name.chars();
    match cs.next() {
        Some(c) if c.is_ascii_lowercase() => {}
        _ => return false,
    }
    name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
}

fn tokenize(line: &str, ln: usize) -> Result<Vec<Token>, String> {
    let chars: Vec<char> = line.chars().collect();
    let mut i = 0;
    let mut out: Vec<Token> = Vec::new();
    while i < chars.len() {
        let c = chars[i];
        if c.is_whitespace() {
            i += 1;
            continue;
        }
        if c == '"' {
            i += 1;
            let mut s = String::new();
            let mut closed = false;
            while i < chars.len() {
                let ch = chars[i];
                if ch == '\\' {
                    if i + 1 >= chars.len() {
                        return Err(format!("第 {ln} 行：双引号里的反斜杠后面缺少内容"));
                    }
                    let next = chars[i + 1];
                    match next {
                        '"' => s.push('"'),
                        '\\' => s.push('\\'),
                        'n' => s.push('\n'),
                        't' => s.push('\t'),
                        other => {
                            s.push('\\');
                            s.push(other);
                        }
                    }
                    i += 2;
                    continue;
                }
                if ch == '"' {
                    closed = true;
                    i += 1;
                    break;
                }
                s.push(ch);
                i += 1;
            }
            if !closed {
                return Err(format!("第 {ln} 行：双引号没有闭合"));
            }
            out.push(Token { value: s, quoted: true });
            continue;
        }
        let mut s = String::new();
        while i < chars.len() && !chars[i].is_whitespace() {
            s.push(chars[i]);
            i += 1;
        }
        out.push(Token { value: s, quoted: false });
    }
    Ok(out)
}

fn split_opt(token: &str) -> Option<(String, String)> {
    let idx = token.find('=')?;
    let key = &token[..idx];
    if key.is_empty() || !is_op_name(key) {
        return None;
    }
    Some((key.to_string(), token[idx + 1..].to_string()))
}

fn validate_op(ln: usize, name: &str, args: &[String], opts: &[(String, String)]) -> Result<(), String> {
    if let Some((k, _)) = opts.first() {
        return Err(format!("第 {ln} 行：{name} 不支持参数 {k}=..."));
    }
    match name {
        "append" | "prepend" => {
            if args.len() != 1 {
                return Err(format!("第 {ln} 行：{name} 需要 1 个文本参数，例如 {name} \"要写的内容\""));
            }
        }
        "replace" => {
            if args.len() != 3 || args[1] != "->" {
                return Err(format!("第 {ln} 行：replace 的写法是 replace \"旧\" -> \"新\""));
            }
            if args[0].is_empty() {
                return Err(format!("第 {ln} 行：replace 的旧文本不能为空"));
            }
        }
        "tag" => {}
        "color" => {
            if args.len() != 1 {
                return Err(format!("第 {ln} 行：color 需要 1 个颜色名"));
            }
            if !COLORS.contains(&args[0].as_str()) {
                return Err(format!("第 {ln} 行：color 只能是 {}", COLORS.join(" / ")));
            }
        }
        "pin" => {
            if args.len() != 1 || (args[0] != "true" && args[0] != "false") {
                return Err(format!("第 {ln} 行：pin 只能是 true 或 false"));
            }
        }
        "remind" => {
            if args.len() != 1 {
                return Err(format!("第 {ln} 行：remind 需要分钟数或 off"));
            }
            let a = &args[0];
            if a != "off" {
                match a.parse::<i64>() {
                    Ok(n) if n > 0 => {}
                    _ => return Err(format!("第 {ln} 行：remind 只能是大于 0 的分钟数或 off")),
                }
            }
        }
        "create" => {
            if args.len() != 1 || args[0].trim().is_empty() {
                return Err(format!("第 {ln} 行：create 需要 1 个非空的内容参数"));
            }
        }
        "delete" => {
            if !args.is_empty() {
                return Err(format!("第 {ln} 行：delete 不需要参数"));
            }
        }
        _ => return Err(format!("第 {ln} 行：不认识的操作「{name}」")),
    }
    Ok(())
}

/// 解析 DSL 文本：每行一个操作，`#` 开头为注释，支持双引号转义 \" \\ \n \t。
pub fn parse_plan(plan: &str) -> Result<Vec<Op>, String> {
    let mut ops: Vec<Op> = Vec::new();
    for (idx, raw) in plan.lines().enumerate() {
        let ln = idx + 1;
        let line = raw.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let tokens = tokenize(line, ln)?;
        if tokens.is_empty() {
            continue;
        }
        let name = tokens[0].value.clone();
        if !is_op_name(&name) {
            return Err(format!("第 {ln} 行：操作名只能用小写英文，例如 append、replace"));
        }
        if !KNOWN_OPS.contains(&name.as_str()) {
            return Err(format!("第 {ln} 行：不认识的操作「{name}」"));
        }
        let mut args: Vec<String> = Vec::new();
        let mut opts: Vec<(String, String)> = Vec::new();
        for t in tokens.into_iter().skip(1) {
            if !t.quoted {
                if let Some(pair) = split_opt(&t.value) {
                    opts.push(pair);
                    continue;
                }
            }
            args.push(t.value);
        }
        validate_op(ln, &name, &args, &opts)?;
        ops.push(Op { line: ln, name, args, opts });
    }
    Ok(ops)
}

fn color_name(c: &str) -> &'static str {
    match c {
        "yellow" => "黄色",
        "pink" => "粉色",
        "blue" => "蓝色",
        "green" => "绿色",
        "purple" => "紫色",
        "orange" => "橙色",
        "gray" => "灰色",
        _ => "黄色",
    }
}

fn short(s: &str) -> String {
    s.chars().take(12).collect()
}

/// 逐条执行操作。内容类操作（append / prepend / replace）合并后只保存一次，保留历史版本。
pub fn apply_ops(store: &mut Store, id: &str, ops: &[Op]) -> Result<ApplyOutcome, String> {
    if !store.note_exists(id) {
        return Err("便签不存在".into());
    }
    let mut content = store.read_content(id)?;
    let original = content.clone();
    let mut out = ApplyOutcome {
        before_content: original.clone(),
        before_meta: store.meta.notes.get(id).cloned(),
        ..Default::default()
    };
    let mut delete_after = false;
    for op in ops {
        match op.name.as_str() {
            "append" => {
                let text = &op.args[0];
                let base = content.trim_end();
                content = if base.is_empty() {
                    format!("{text}\n")
                } else {
                    format!("{base}\n\n{text}\n")
                };
                out.messages.push("已追加内容到便签末尾".into());
            }
            "prepend" => {
                let text = &op.args[0];
                let base = content.trim_start();
                content = if base.is_empty() {
                    format!("{text}\n")
                } else {
                    format!("{text}\n\n{base}")
                };
                out.messages.push("已插入内容到便签开头".into());
            }
            "replace" => {
                let old = &op.args[0];
                let new = &op.args[2];
                let count = content.matches(old.as_str()).count();
                if count > 0 {
                    content = content.replace(old.as_str(), new.as_str());
                    out.messages.push(format!("已替换 {count} 处「{}」", short(old)));
                } else {
                    out.messages.push(format!("没有找到要替换的内容「{}」", short(old)));
                }
            }
            "tag" => {
                let tags = op.args.clone();
                store.update_meta(
                    id,
                    NoteMetaPatch {
                        tags: Some(tags.clone()),
                        ..Default::default()
                    },
                )?;
                out.meta_changed = true;
                if tags.is_empty() {
                    out.messages.push("已清空标签".into());
                } else {
                    out.messages.push(format!("已设置标签：{}", tags.join("、")));
                }
            }
            "color" => {
                let c = valid_color(&op.args[0]);
                store.update_meta(
                    id,
                    NoteMetaPatch {
                        color: Some(c.clone()),
                        ..Default::default()
                    },
                )?;
                out.meta_changed = true;
                out.messages.push(format!("颜色已改为{}", color_name(&c)));
            }
            "pin" => {
                let pinned = op.args[0] == "true";
                store.update_meta(
                    id,
                    NoteMetaPatch {
                        pinned: Some(pinned),
                        ..Default::default()
                    },
                )?;
                out.meta_changed = true;
                out.messages.push(if pinned { "已置顶".into() } else { "已取消置顶".into() });
            }
            "remind" => {
                let arg = &op.args[0];
                let value = if arg == "off" {
                    Some(String::new())
                } else {
                    let mins: i64 = arg
                        .parse()
                        .map_err(|_| format!("第 {} 行：remind 参数不对", op.line))?;
                    let at = Local::now() + Duration::minutes(mins);
                    Some(at.to_rfc3339_opts(SecondsFormat::Secs, false))
                };
                store.update_meta(
                    id,
                    NoteMetaPatch {
                        remind_at: value,
                        ..Default::default()
                    },
                )?;
                out.meta_changed = true;
                if arg == "off" {
                    out.messages.push("已清除提醒".into());
                } else {
                    out.messages.push(format!("已设置 {arg} 分钟后提醒"));
                }
            }
            "create" => {
                let dto = store.create_note(Some(op.args[0].clone()), None)?;
                out.created.push(dto.id.clone());
                out.messages.push(format!("已新建便签「{}」", dto.title));
            }
            "delete" => {
                delete_after = true;
            }
            other => return Err(format!("第 {} 行：不认识的操作「{other}」", op.line)),
        }
    }
    if content != original {
        store.save_note(id, &content)?;
        out.content_changed = true;
    }
    if delete_after {
        out.deleted_content = Some(content.clone());
        out.deleted_meta = store.meta.notes.get(id).cloned();
        store.delete_note(id, true)?;
        out.deleted = true;
        out.messages.push("已删除当前便签到回收站".into());
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::Store;
    use tempfile::tempdir;

    fn new_store() -> (tempfile::TempDir, Store) {
        let dir = tempdir().unwrap();
        let root = dir.path().to_path_buf();
        let store = Store::load_at(root, Some(dir.path().to_path_buf()));
        (dir, store)
    }

    #[test]
    fn parse_basic_and_escapes() {
        let plan = "# 注释\n\nappend \"第一行\\n第二行 \\\"引用\\\" \\\\ 结束\"\ncolor blue\npin false\nremind 30\ntag \"工作\" \"测试\"\ndelete\n";
        let ops = parse_plan(plan).unwrap();
        assert_eq!(ops.len(), 6);
        assert_eq!(ops[0].name, "append");
        assert_eq!(ops[0].line, 3);
        assert_eq!(ops[0].args[0], "第一行\n第二行 \"引用\" \\ 结束");
        assert_eq!(ops[1].args, vec!["blue".to_string()]);
        assert_eq!(ops[2].args, vec!["false".to_string()]);
        assert_eq!(ops[3].args, vec!["30".to_string()]);
        assert_eq!(ops[4].args, vec!["工作".to_string(), "测试".to_string()]);
        assert_eq!(ops[5].name, "delete");
        assert!(ops[5].args.is_empty());
    }

    #[test]
    fn parse_replace_and_tag_clear() {
        let ops = parse_plan("replace \"旧\" -> \"新\"\ntag\nremind off\n").unwrap();
        assert_eq!(ops[0].args, vec!["旧".to_string(), "->".to_string(), "新".to_string()]);
        assert!(ops[1].args.is_empty());
        assert_eq!(ops[2].args, vec!["off".to_string()]);
    }

    #[test]
    fn parse_errors_have_line_numbers() {
        let e = parse_plan("append \"a\"\n\nfrobnicate \"x\"").unwrap_err();
        assert!(e.contains("第 3 行"), "{e}");
        assert!(e.contains("不认识的操作"), "{e}");
        let e = parse_plan("color purple\ncolor black").unwrap_err();
        assert!(e.contains("第 2 行") && e.contains("color"), "{e}");
        let e = parse_plan("pin yes").unwrap_err();
        assert!(e.contains("第 1 行") && e.contains("true"), "{e}");
        let e = parse_plan("replace \"a\" \"b\"").unwrap_err();
        assert!(e.contains("第 1 行") && e.contains("replace"), "{e}");
        let e = parse_plan("remind 0").unwrap_err();
        assert!(e.contains("第 1 行") && e.contains("remind"), "{e}");
        let e = parse_plan("append \"没有闭合").unwrap_err();
        assert!(e.contains("第 1 行") && e.contains("双引号"), "{e}");
        let e = parse_plan("Append \"大写\"").unwrap_err();
        assert!(e.contains("第 1 行"), "{e}");
        let e = parse_plan("create \"  \"").unwrap_err();
        assert!(e.contains("第 1 行") && e.contains("create"), "{e}");
        let e = parse_plan("append \"a\" foo=bar").unwrap_err();
        assert!(e.contains("第 1 行") && e.contains("不支持参数"), "{e}");
    }

    #[test]
    fn apply_content_and_meta() {
        let (_dir, mut store) = new_store();
        let note = store.create_note(Some("旧内容\n\n旧内容".into()), Some("yellow".into())).unwrap();
        let ops = parse_plan(
            "append \"新内容\"\nprepend \"开头\"\nreplace \"旧内容\" -> \"新内容\"\ntag \"工作\" \"测试\"\ncolor blue\npin false\nremind 30\ncreate \"另一张便签\"",
        )
        .unwrap();
        let out = apply_ops(&mut store, &note.id, &ops).unwrap();
        assert!(out.content_changed);
        assert!(out.meta_changed);
        assert!(!out.deleted);
        assert_eq!(out.created.len(), 1);
        assert_eq!(out.messages.len(), 8);

        let content = store.read_content(&note.id).unwrap();
        assert!(content.starts_with("开头\n\n"));
        assert!(content.contains("新内容\n\n新内容"));
        assert!(content.trim_end().ends_with("新内容"));
        assert!(!content.contains("旧内容"));

        let saved = store.get_note(&note.id).unwrap();
        assert_eq!(saved.tags, vec!["工作".to_string(), "测试".to_string()]);
        assert_eq!(saved.color, "blue");
        assert!(!saved.pinned);
        assert!(saved.remind_at.is_some());
        // 合并保存只留一份历史版本
        assert_eq!(store.list_history(&note.id).len(), 1);

        let created = store.get_note(&out.created[0]).unwrap();
        assert_eq!(created.content, "另一张便签");
    }

    #[test]
    fn apply_remind_off_and_tag_clear() {
        let (_dir, mut store) = new_store();
        let note = store.create_note(Some("内容".into()), None).unwrap();
        let ops = parse_plan("remind 10\ntag \"临时\"").unwrap();
        apply_ops(&mut store, &note.id, &ops).unwrap();
        assert!(store.get_note(&note.id).unwrap().remind_at.is_some());
        let ops = parse_plan("remind off\ntag").unwrap();
        let out = apply_ops(&mut store, &note.id, &ops).unwrap();
        assert!(out.meta_changed);
        let after = store.get_note(&note.id).unwrap();
        assert!(after.remind_at.is_none());
        assert!(after.tags.is_empty());
        assert!(out.messages.iter().any(|m| m.contains("清除提醒")));
        assert!(out.messages.iter().any(|m| m.contains("清空标签")));
    }

    #[test]
    fn apply_delete_and_missing_note() {
        let (_dir, mut store) = new_store();
        let note = store.create_note(Some("要删除".into()), None).unwrap();
        let ops = parse_plan("delete").unwrap();
        let out = apply_ops(&mut store, &note.id, &ops).unwrap();
        assert!(out.deleted);
        assert!(!store.note_exists(&note.id));
        assert!(out.messages.iter().any(|m| m.contains("删除")));

        let ops = parse_plan("append \"x\"").unwrap();
        let err = apply_ops(&mut store, &note.id, &ops).unwrap_err();
        assert_eq!(err, "便签不存在");
    }

    #[test]
    fn parse_failure_keeps_note_untouched() {
        let (_dir, mut store) = new_store();
        let note = store.create_note(Some("原内容".into()), None).unwrap();
        assert!(parse_plan("append \"x\"\ncolor nope").is_err());
        assert_eq!(store.read_content(&note.id).unwrap(), "原内容");
        assert!(store.list_history(&note.id).is_empty());
    }

    #[test]
    fn append_on_empty_note() {
        let (_dir, mut store) = new_store();
        let note = store.create_note(Some("".into()), None).unwrap();
        let ops = parse_plan("append \"- [ ] 写周报\"").unwrap();
        apply_ops(&mut store, &note.id, &ops).unwrap();
        assert_eq!(store.read_content(&note.id).unwrap(), "- [ ] 写周报\n");
    }

    #[test]
    fn apply_outcome_carries_undo_snapshot() {
        let (_dir, mut store) = new_store();
        let note = store.create_note(Some("原内容".into()), Some("pink".into())).unwrap();
        let ops = parse_plan("append \"追加\"\ncolor blue\ncreate \"新便签\"").unwrap();
        let out = apply_ops(&mut store, &note.id, &ops).unwrap();
        assert_eq!(out.before_content, "原内容");
        let before_meta = out.before_meta.clone().unwrap();
        assert_eq!(before_meta.color, "pink");
        assert_eq!(out.created.len(), 1);
        assert!(out.deleted_content.is_none());
        assert!(out.deleted_meta.is_none());

        let ops = parse_plan("delete").unwrap();
        let out2 = apply_ops(&mut store, &note.id, &ops).unwrap();
        assert!(out2.deleted);
        assert!(out2.deleted_content.unwrap().contains("追加"));
        assert_eq!(out2.deleted_meta.unwrap().color, "blue");
    }
}
