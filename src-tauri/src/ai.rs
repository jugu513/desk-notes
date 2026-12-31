use crate::models::{AiPlan, AiSettings};
use serde_json::json;

/// 内置免费模型：讯飞星火 lite，密钥与北风、微信读书个人版共用同一套配置（XOR 混淆）。
/// 只用于内置免费模型；用户可在设置里换成自己的接口地址、模型和密钥。
const BUILTIN_BASE: &str = "https://spark-api-open.xf-yun.com/v1";
const BUILTIN_MODEL: &str = "lite";
const BUILTIN_KEY_BYTES: [u8; 41] = [
    50, 4, 17, 55, 6, 87, 91, 84, 87, 93, 186, 129, 175, 177, 173, 195, 220, 204, 225, 215, 100, 5,
    22, 23, 14, 119, 127, 115, 68, 96, 187, 185, 130, 135, 144, 242, 230, 222, 242, 219, 2,
];

fn builtin_key() -> String {
    BUILTIN_KEY_BYTES
        .iter()
        .enumerate()
        .map(|(i, b)| (b ^ 0x5A ^ (((i * 13) & 255) as u8)) as char)
        .collect()
}

pub fn effective_base(ai: &AiSettings) -> String {
    let b = ai.base_url.trim().trim_end_matches('/');
    if b.is_empty() {
        BUILTIN_BASE.to_string()
    } else {
        b.to_string()
    }
}

pub fn effective_model(ai: &AiSettings) -> String {
    let m = ai.model.trim();
    if m.is_empty() {
        BUILTIN_MODEL.to_string()
    } else {
        m.to_string()
    }
}

pub fn effective_key(ai: &AiSettings) -> String {
    let k = ai.api_key.trim();
    if k.is_empty() {
        builtin_key()
    } else {
        k.to_string()
    }
}

/// 纯文本对话：只用 system + user 两段文字，不传图片。
pub fn chat(ai: &AiSettings, system: &str, user: &str) -> Result<String, String> {
    if !ai.enabled {
        return Err("AI 智能增强未开启，请到 设置 → AI 智能增强 打开".into());
    }
    let base = effective_base(ai);
    let url = format!("{base}/chat/completions");
    let key = effective_key(ai);
    let model = effective_model(ai);
    let body = json!({
        "model": model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "temperature": 0.3,
        "max_tokens": 900,
        "stream": false,
    });
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(std::time::Duration::from_secs(10))
        .timeout(std::time::Duration::from_secs(90))
        .build();
    let resp = agent
        .post(&url)
        .set("Authorization", &format!("Bearer {key}"))
        .set("Content-Type", "application/json")
        .send_json(body);
    let resp = match resp {
        Ok(r) => r,
        Err(ureq::Error::Status(code, _)) => {
            return Err(match code {
                401 | 403 => "AI 智能增强密钥无效或没有权限，请到 设置 → AI 智能增强 检查".into(),
                404 => "AI 智能增强接口地址不对，找不到 chat/completions".into(),
                429 => "AI 智能增强请求太频繁，稍后再试".into(),
                500..=599 => "AI 智能增强服务暂时不可用，稍后再试".into(),
                _ => format!("AI 智能增强请求失败（HTTP {code}）"),
            })
        }
        Err(ureq::Error::Transport(t)) => return Err(format!("连不上 AI 智能增强服务：{t}")),
    };
    let value: serde_json::Value = resp.into_json().map_err(|e| format!("AI 智能增强返回格式不对: {e}"))?;
    if let Some(err) = value.get("error") {
        let msg = err
            .get("message")
            .and_then(|v| v.as_str())
            .unwrap_or("AI 智能增强返回错误");
        return Err(format!("AI 智能增强返回错误：{msg}"));
    }
    let text = value
        .get("choices")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("message"))
        .and_then(|m| m.get("content"))
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    if text.is_empty() {
        return Err("AI 智能增强没有返回内容，请稍后再试".into());
    }
    Ok(text)
}

/// 只接受 fast / standard / precise，其余回退 standard。
pub fn valid_mode(m: &str) -> String {
    match m.trim() {
        "fast" => "fast".into(),
        "standard" => "standard".into(),
        "precise" => "precise".into(),
        _ => "standard".into(),
    }
}

pub fn mode_label(m: &str) -> &'static str {
    match valid_mode(m).as_str() {
        "fast" => "快速",
        "precise" => "精准",
        _ => "标准",
    }
}

const REVIEW_SUFFIX: &str = "你现在只做审核，不要执行。检查计划是否满足用户需求、操作名与参数是否合法完整。没问题时第一行只输出：授权。第二行起用一句话说明。有问题时不要输出授权，直接输出修正后的完整 DSL（只含操作，不要解释）。";

/// 以 ASCII 小写操作名开头（单词只含小写字母 / 数字 / 下划线）。
fn starts_with_op(line: &str) -> bool {
    let t = line.trim();
    let word: String = t.chars().take_while(|c| !c.is_whitespace()).collect();
    let mut cs = word.chars();
    match cs.next() {
        Some(c) if c.is_ascii_lowercase() => {}
        _ => return false,
    }
    word.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
}

/// 清理生成结果：去 Markdown 围栏，只保留以 ASCII 小写操作名开头或 # 注释的行。
pub fn clean_plan(text: &str) -> String {
    let mut lines: Vec<String> = Vec::new();
    for raw in text.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with("```") {
            continue;
        }
        if line.starts_with('#') || starts_with_op(line) {
            lines.push(line.to_string());
        }
    }
    lines.join("\n")
}

fn strip_md(line: &str) -> String {
    line.trim()
        .trim_start_matches(|c: char| matches!(c, '#' | '*' | '-' | '>' | '_' | '`' | '+' | ' ' | '\t'))
        .trim_end_matches(|c: char| matches!(c, '*' | '_' | '`' | ' ' | '\t'))
        .trim()
        .to_string()
}

enum ReviewVerdict {
    Approved(String),
    Corrected(String),
    Note(String),
}

fn parse_review(text: &str) -> ReviewVerdict {
    let raw_lines: Vec<&str> = text.lines().map(|l| l.trim()).filter(|l| !l.is_empty()).collect();
    let first = strip_md(raw_lines.first().copied().unwrap_or(""));
    let upper = first.to_ascii_uppercase();
    if first.starts_with("授权")
        || first.starts_with("通过")
        || upper.starts_with("APPROVED")
        || upper.starts_with("OK")
    {
        let note = raw_lines
            .iter()
            .skip(1)
            .map(|l| strip_md(l))
            .filter(|l| !l.is_empty())
            .collect::<Vec<_>>()
            .join(" ");
        return ReviewVerdict::Approved(if note.is_empty() { "复核通过".into() } else { note });
    }
    let cleaned = clean_plan(text);
    if cleaned.lines().any(starts_with_op) {
        return ReviewVerdict::Corrected(cleaned);
    }
    ReviewVerdict::Note(if first.is_empty() { "复核未通过".into() } else { first })
}

/// 按模式生成计划并复核：
/// fast = 生成 1 轮直接授权；standard = 生成 + 1 轮复核；precise = 生成 + 最多 3 轮复核直到通过。
pub fn plan_with<F>(ai: &AiSettings, system: &str, user: &str, call: F) -> Result<AiPlan, String>
where
    F: Fn(&str, &str) -> Result<String, String>,
{
    if !ai.enabled {
        return Err("AI 智能增强未开启，请到 设置 → AI 智能增强 打开".into());
    }
    let mode = valid_mode(&ai.mode);
    let generated = call(system, user)?;
    let mut plan = clean_plan(&generated);
    let mut rounds: u32 = 1;
    if mode == "fast" {
        return Ok(AiPlan {
            mode,
            plan,
            review: "快速模式：直接生成，未做复核".into(),
            authorized: true,
            rounds,
        });
    }
    let max_reviews: u32 = if mode == "precise" { 3 } else { 1 };
    let review_system = format!("{system}\n\n{REVIEW_SUFFIX}");
    let mut review = String::from("复核未通过");
    let mut authorized = false;
    for _ in 0..max_reviews {
        let review_user = format!("用户需求：\n{user}\n\n待检查计划：\n{plan}");
        let resp = call(&review_system, &review_user)?;
        rounds += 1;
        match parse_review(&resp) {
            ReviewVerdict::Approved(note) => {
                authorized = true;
                review = note;
                break;
            }
            ReviewVerdict::Corrected(next) => {
                plan = next;
                review = "复核修正了计划，尚未授权".into();
            }
            ReviewVerdict::Note(note) => {
                review = note;
                break;
            }
        }
    }
    Ok(AiPlan {
        mode,
        plan,
        review,
        authorized,
        rounds,
    })
}

/// 用真实 chat 调用 plan_with。
pub fn run_plan(ai: &AiSettings, system: &str, user: &str) -> Result<AiPlan, String> {
    plan_with(ai, system, user, |s, u| chat(ai, s, u))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builtin_key_decodes_to_non_empty() {
        let k = builtin_key();
        assert!(k.len() >= 30);
        assert!(!k.contains('\u{0}'));
    }

    #[test]
    fn effective_settings_fall_back_to_builtin() {
        let mut ai = AiSettings::default();
        assert_eq!(effective_base(&ai), "https://spark-api-open.xf-yun.com/v1");
        assert_eq!(effective_model(&ai), "lite");
        assert_eq!(effective_key(&ai), builtin_key());
        ai.base_url = " https://example.com/v1/ ".into();
        ai.model = " custom ".into();
        ai.api_key = " sk-test ".into();
        assert_eq!(effective_base(&ai), "https://example.com/v1");
        assert_eq!(effective_model(&ai), "custom");
        assert_eq!(effective_key(&ai), "sk-test");
    }

    #[test]
    fn disabled_ai_returns_error() {
        let mut ai = AiSettings::default();
        ai.enabled = false;
        let err = chat(&ai, "s", "u").unwrap_err();
        assert!(err.contains("未开启"));
        assert!(err.contains("设置 → AI 智能增强"));
        assert!(!err.contains("设置 → AI 打开"));
    }

    #[test]
    fn mode_validation_and_labels() {
        assert_eq!(valid_mode("fast"), "fast");
        assert_eq!(valid_mode("standard"), "standard");
        assert_eq!(valid_mode("precise"), "precise");
        assert_eq!(valid_mode(""), "standard");
        assert_eq!(valid_mode("weird"), "standard");
        assert_eq!(mode_label("fast"), "快速");
        assert_eq!(mode_label("standard"), "标准");
        assert_eq!(mode_label("precise"), "精准");
        assert_eq!(mode_label("weird"), "标准");
    }

    fn ai_with_mode(mode: &str) -> AiSettings {
        AiSettings {
            mode: mode.into(),
            ..Default::default()
        }
    }

    #[test]
    fn fast_mode_generates_once_and_authorizes() {
        let ai = ai_with_mode("fast");
        let calls = std::cell::RefCell::new(Vec::<String>::new());
        let plan = plan_with(&ai, "sys", "需求", |s, u| {
            calls.borrow_mut().push(format!("{s}|{u}"));
            Ok("```text\nappend \"新内容\"\n这是解释\n```".into())
        })
        .unwrap();
        assert_eq!(plan.mode, "fast");
        assert_eq!(plan.rounds, 1);
        assert!(plan.authorized);
        assert_eq!(plan.plan, "append \"新内容\"");
        assert_eq!(plan.review, "快速模式：直接生成，未做复核");
        assert_eq!(calls.borrow().len(), 1);
    }

    #[test]
    fn standard_mode_generates_and_reviews_once() {
        let ai = ai_with_mode("standard");
        let calls = std::cell::RefCell::new(Vec::<String>::new());
        let plan = plan_with(&ai, "sys", "需求", |s, u| {
            let n = calls.borrow().len();
            calls.borrow_mut().push(format!("{s}|{u}"));
            if n == 0 {
                Ok("append \"待办\"".into())
            } else {
                Ok("**授权**\n计划满足需求，操作合法".into())
            }
        })
        .unwrap();
        assert_eq!(plan.mode, "standard");
        assert_eq!(plan.rounds, 2);
        assert!(plan.authorized);
        assert_eq!(plan.plan, "append \"待办\"");
        assert_eq!(plan.review, "计划满足需求，操作合法");
        let calls_ref = calls.borrow();
        assert_eq!(calls_ref.len(), 2);
        assert!(calls_ref[1].contains(REVIEW_SUFFIX));
        assert!(calls_ref[1].contains("append \"待办\""));
    }

    #[test]
    fn review_correction_replaces_plan() {
        let ai = ai_with_mode("standard");
        let calls = std::cell::RefCell::new(0);
        let plan = plan_with(&ai, "sys", "需求", |_s, _u| {
            let n = *calls.borrow();
            *calls.borrow_mut() += 1;
            if n == 0 {
                Ok("append \"草稿\"".into())
            } else {
                Ok("append \"修正后\"\ncolor blue".into())
            }
        })
        .unwrap();
        assert_eq!(plan.rounds, 2);
        assert!(!plan.authorized);
        assert_eq!(plan.plan, "append \"修正后\"\ncolor blue");
        assert!(plan.review.contains("修正"));
    }

    #[test]
    fn precise_mode_reviews_until_approved() {
        let ai = ai_with_mode("precise");
        let calls = std::cell::RefCell::new(0);
        let plan = plan_with(&ai, "sys", "需求", |_s, _u| {
            let n = *calls.borrow();
            *calls.borrow_mut() += 1;
            match n {
                0 => Ok("append \"第一版\"".into()),
                1 => Ok("append \"第二版\"".into()),
                2 => Ok("append \"第三版\"".into()),
                _ => Ok("授权\n多轮复核通过".into()),
            }
        })
        .unwrap();
        assert_eq!(plan.mode, "precise");
        assert_eq!(plan.rounds, 4);
        assert!(plan.authorized);
        assert_eq!(plan.plan, "append \"第三版\"");
        assert_eq!(plan.review, "多轮复核通过");
    }

    #[test]
    fn precise_mode_stops_after_three_reviews() {
        let ai = ai_with_mode("precise");
        let calls = std::cell::RefCell::new(0);
        let plan = plan_with(&ai, "sys", "需求", |_s, _u| {
            let n = *calls.borrow();
            *calls.borrow_mut() += 1;
            if n == 0 {
                Ok("append \"草稿\"".into())
            } else {
                Ok("append \"再改\"".into())
            }
        })
        .unwrap();
        assert_eq!(plan.rounds, 4);
        assert!(!plan.authorized);
        assert_eq!(plan.plan, "append \"再改\"");
    }

    #[test]
    fn review_parsing_edges() {
        // 首行去掉 markdown 符号后识别授权
        assert!(matches!(parse_review("## 授权\n没问题"), ReviewVerdict::Approved(_)));
        assert!(matches!(parse_review("APPROVED\nok"), ReviewVerdict::Approved(_)));
        assert!(matches!(parse_review("通过：符合要求"), ReviewVerdict::Approved(_)));
        assert!(matches!(parse_review("**OK**\n可以"), ReviewVerdict::Approved(_)));
        // 否定不算通过
        assert!(!matches!(parse_review("不授权\n计划缺少参数"), ReviewVerdict::Approved(_)));
        assert!(matches!(parse_review("不授权\n计划缺少参数"), ReviewVerdict::Note(_)));
        // 只有注释、没有操作行时不替换计划
        assert!(matches!(parse_review("建议补充参数\n# 注释"), ReviewVerdict::Note(_)));
        // 含合法 DSL 行视为修正
        match parse_review("有问题\nappend \"修正\"") {
            ReviewVerdict::Corrected(p) => assert_eq!(p, "append \"修正\""),
            _ => panic!("应当识别为修正计划"),
        }
        // 清理生成结果：去围栏、去解释、保留注释
        let cleaned = clean_plan("```\n# 计划\nappend \"a\"\n这里的解释不该保留\n- [ ] 待办\n  color blue\n```");
        assert_eq!(cleaned, "# 计划\nappend \"a\"\ncolor blue");
        match parse_review("没有合法操作") {
            ReviewVerdict::Note(n) => assert_eq!(n, "没有合法操作"),
            _ => panic!("应当保留复核说明"),
        }
    }

    #[test]
    fn plan_with_disabled_returns_error() {
        let mut ai = ai_with_mode("standard");
        ai.enabled = false;
        let err = plan_with(&ai, "s", "u", |_s, _u| Ok("append \"x\"".into())).unwrap_err();
        assert!(err.contains("AI 智能增强未开启"));
        assert!(err.contains("设置 → AI 智能增强"));
    }

    #[test]
    fn plan_with_propagates_call_error() {
        let ai = ai_with_mode("fast");
        let err = plan_with(&ai, "s", "u", |_s, _u| Err("连不上 AI 智能增强服务".into())).unwrap_err();
        assert_eq!(err, "连不上 AI 智能增强服务");
    }
}
