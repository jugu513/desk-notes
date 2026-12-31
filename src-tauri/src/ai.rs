use crate::models::AiSettings;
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
        return Err("AI 功能未开启，请到 设置 → AI 打开".into());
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
                401 | 403 => "AI 密钥无效或没有权限，请到 设置 → AI 检查".into(),
                404 => "AI 接口地址不对，找不到 chat/completions".into(),
                429 => "AI 请求太频繁，稍后再试".into(),
                500..=599 => "AI 服务暂时不可用，稍后再试".into(),
                _ => format!("AI 请求失败（HTTP {code}）"),
            })
        }
        Err(ureq::Error::Transport(t)) => return Err(format!("连不上 AI 服务：{t}")),
    };
    let value: serde_json::Value = resp.into_json().map_err(|e| format!("AI 返回格式不对: {e}"))?;
    if let Some(err) = value.get("error") {
        let msg = err
            .get("message")
            .and_then(|v| v.as_str())
            .unwrap_or("AI 返回错误");
        return Err(format!("AI 返回错误：{msg}"));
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
        return Err("AI 没有返回内容，请稍后再试".into());
    }
    Ok(text)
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
    }
}
