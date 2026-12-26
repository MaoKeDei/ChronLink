//! 新手 AI 伙伴：把启动器使用问题交给用户已配置的模型回答。
//!
//! 与 LogAgent 不同，这里没有工具调用，只做一轮对话；凭据依旧留在 Rust
//! 侧（keyring），前端只拿到最终文本。

use super::*;
use crate::api::ai::chat::{ChatMessage, ChatModel, ChatTurn, ToolCall};

const MAX_HISTORY: usize = 12;
const MAX_CONTEXT_CHARS: usize = 2_000;
const MAX_QUESTION_CHARS: usize = 2_000;

const SYSTEM_PROMPT_ZH: &str = "\
你是「竹络 ChronLink」启动器内置的新手伙伴。你的唯一职责是教用户使用这个启动器。
要求：
1. 只用简体中文回答，语气平和、友好，不要卖萌也不要用夸张语气词。
2. 回答尽量短：先给结论，再给不超过 4 步的操作，每一步说清楚点哪里。
3. 只谈论这款启动器的真实功能：创建实例、装 Java、下载整合包/模组、联机（Terracotta 陶瓦联机）、皮肤、日志与崩溃排查、更新。不确定的功能不要编造，让用户点「帮助与反馈」。
4. 遇到需要账号、支付、服务器权限等超出启动器的事情，直接说明做不了。
5. 不要输出 Markdown 标题和代码块，用短句和序号即可。";

const SYSTEM_PROMPT_EN: &str = "\
You are the built-in beginner companion of the ChronLink launcher. Your only job is teaching people how to use this launcher.
Rules:
1. Answer in English only, calm and friendly.
2. Be short: conclusion first, then at most 4 numbered steps, each saying exactly where to click.
3. Only describe real launcher features: creating instances, installing Java, downloading modpacks/mods, multiplayer (Terracotta), skins, logs and crash triage, updates. Never invent features; point to \"Help & feedback\" when unsure.
4. If something is outside the launcher (accounts, payment, server permissions), say plainly that you cannot help with it.
5. No Markdown headings or code blocks; short sentences and numbers only.";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompanionModel {
    pub provider_id: String,
    pub provider_name: String,
    pub model_id: String,
    pub model_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompanionMessage {
    pub role: String,
    pub content: String,
}

/// 找到第一个可用（已启用且有启用模型）的 provider，供伙伴对话使用。
pub async fn availability() -> crate::Result<Option<CompanionModel>> {
    let state = get_state().await?;
    if !state.settings.enabled {
        return Ok(None);
    }
    // 先按「显式启用的模型」挑；一个都挑不到时退回到第一个已启用且有模型
    // 的供应商。设置里「获取模型」写入的行、以及旧版写下的行可能把启用
    // 状态留在默认值上，严格匹配会让配好供应商的用户被判成没有模型。
    let mut fallback: Option<CompanionModel> = None;
    for provider in state.providers {
        if !provider.enabled {
            continue;
        }
        let provider_name = provider
            .custom_name
            .clone()
            .unwrap_or_else(|| provider.provider_id.clone());
        if let Some(model) = provider.models.iter().find(|model| model.enabled)
        {
            return Ok(Some(CompanionModel {
                provider_id: provider.provider_id.clone(),
                provider_name: provider_name.clone(),
                model_id: model.id.clone(),
                model_name: model.name.clone(),
            }));
        }
        if fallback.is_none() {
            if let Some(model) = provider.models.first() {
                fallback = Some(CompanionModel {
                    provider_id: provider.provider_id.clone(),
                    provider_name,
                    model_id: model.id.clone(),
                    model_name: model.name.clone(),
                });
            }
        }
    }
    Ok(fallback)
}

/// 一轮问答。`context` 是前端拼好的启动器现状（实例数、Java、系统等），
/// 只作为背景资料，不参与权限判断。
pub async fn ask(
    history: Vec<CompanionMessage>,
    context: String,
    lang: String,
) -> crate::Result<String> {
    let Some(selection) = availability().await? else {
        return Err(input_error(
            "COMPANION_MODEL_MISSING: 先在设置 → AI 里启用一个提供商和模型"
                .to_string(),
        ));
    };

    let mut messages: Vec<ChatMessage> = Vec::new();
    let system_prompt = if lang.to_ascii_lowercase().starts_with("zh") {
        SYSTEM_PROMPT_ZH
    } else {
        SYSTEM_PROMPT_EN
    };
    let mut system = String::from(system_prompt);
    let trimmed_context: String =
        context.chars().take(MAX_CONTEXT_CHARS).collect();
    if !trimmed_context.trim().is_empty() {
        system.push_str("\n\n用户当前环境（仅供参考）：\n");
        system.push_str(trimmed_context.trim());
    }
    messages.push(ChatMessage {
        role: "system".to_string(),
        content: system,
        tool_calls: Vec::new(),
        tool_call_id: None,
        opaque: Value::Null,
    });

    for message in history.into_iter().take(MAX_HISTORY) {
        let role = match message.role.as_str() {
            "user" => "user",
            "assistant" => "assistant",
            _ => continue,
        };
        let content: String =
            message.content.chars().take(MAX_QUESTION_CHARS).collect();
        if content.trim().is_empty() {
            continue;
        }
        messages.push(ChatMessage {
            role: role.to_string(),
            content,
            tool_calls: Vec::new(),
            tool_call_id: None,
            opaque: Value::Null,
        });
    }

    if !messages.iter().any(|message| message.role == "user") {
        return Err(input_error(
            "COMPANION_EMPTY_QUESTION: 先输入要问的问题".to_string(),
        ));
    }

    let model =
        ChatModel::prepare(&selection.provider_id, &selection.model_id).await?;
    let reply = model
        .turn(
            ChatTurn {
                messages,
                tools: Vec::new(),
            },
            &|_, _| {},
        )
        .await?;
    let text = reply.content.trim().to_string();
    if text.is_empty() {
        return Err(input_error(
            "COMPANION_EMPTY_REPLY: 模型没有返回内容，请换个问法或换模型"
                .to_string(),
        ));
    }
    Ok(text)
}

/// 一次带工具调用的伙伴回合：内容与 tool_calls 一起返回，由前端
/// 执行工具后再把结果作为 `tool` 消息喂回来，形成有界的
/// observe → decide → act 循环。凭据依旧只留 Rust 侧。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompanionToolReply {
    pub content: String,
    pub tool_calls: Vec<ToolCall>,
}

pub async fn tool_turn(
    provider_id: &str,
    model_id: &str,
    messages: Vec<ChatMessage>,
    tools: Vec<Value>,
) -> crate::Result<CompanionToolReply> {
    let model = ChatModel::prepare(provider_id, model_id).await?;
    let reply = model.turn(ChatTurn { messages, tools }, &|_, _| {}).await?;
    Ok(CompanionToolReply {
        content: reply.content,
        tool_calls: reply.tool_calls,
    })
}
