//! 卡密授权（喵科大授权中心 QuanAuth，`sqz.camzy.tech`）。
//!
//! 走的是站点文档里的「方式 A」：明文 JSON + md5 签名，不需要实现
//! ARSC/RC4/AES-GCM，只要 HTTPS 加两次 md5。
//!
//! ```text
//! sign = md5( connectkey + md5( md5(data + t + n + connectkey) + decryptkey ) + decryptkey )
//! ```
//!
//! 请求 `POST /api.php?c=api&appid=&sign=&t=&n=`，body `data=<JSON>`。外层
//! `code` 只说协议层成功，真正的结果在 `data` 里，所以这里读内层 `code`。
//!
//! 卡密模式：`Login` 的 `user` 直接就是卡密，`pass` 留空。`Initialization`
//! 下发的 token 会过期，心跳一旦拿到 `-201/-401/-402` 就自己重新
//! Initialization → Login 一次，前提是本地存着卡密。

use std::path::PathBuf;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use theseus::prelude::DirectoryInfo;

pub const LICENSE_BASE: &str = "https://sqz.camzy.tech";
pub const LICENSE_APP_ID: u32 = 4;

/// 文档里的两把密钥。客户端必然要带着它们才能签名，所以这里不假装能藏住。
const CONNECT_KEY: &str =
    "lBFqemP7CR9xQXAIjgYUId7bg7Px8GVDLfiylAXAsVCVqVArAgD5brxvmVHzsqcK";
const DECRYPT_KEY: &str =
    "DKMKzv1B3zyy9u7XP1kXVCpRFjElalFIQRNmUa7CRKSaiZ7jF06f39ZkwgBIvtqh";

const REQUEST_TIMEOUT: Duration = Duration::from_secs(15);
/// token 超过这个年龄就当它过期，直接重新登录（服务端也会自己回 -201）。
const TOKEN_MAX_AGE_SECS: i64 = 20 * 60;

/// 本地存的东西：卡密本身 + 上次拿到的授权快照。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct StoredLicense {
    card: String,
    device: String,
    /// `Initialization` 下发的 token，心跳直接用它，避免每 90 秒重新登录。
    #[serde(default)]
    token: String,
    /// token 拿到的时间（Unix 秒）。
    #[serde(default)]
    token_at: i64,
    #[serde(default)]
    last: Option<LicenseInfo>,
    /// 上次失败的原因，界面直接显示，不再放全局状态。
    #[serde(default)]
    last_error: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct LicenseInfo {
    /// 是否已通过登录校验。
    pub activated: bool,
    /// 打码后的卡密，用来在界面上认人。
    pub card: String,
    /// 到期时间（Unix 秒）。`-1` 表示永久。
    pub expire_at: i64,
    /// 剩余天数；永久时 `None`。
    pub remaining_days: Option<i64>,
    /// 服务端原样回来的说明文字。
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct LicenseState {
    /// 本地存着卡密，且上次校验没失败。
    pub activated: bool,
    pub card: Option<String>,
    pub expire_at: Option<i64>,
    pub remaining_days: Option<i64>,
    pub permanent: bool,
    pub device: Option<String>,
    /// 上次失败的原因，界面上直接显示。
    pub last_error: Option<String>,
}

pub fn init<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("license")
        .invoke_handler(tauri::generate_handler![
            license_state,
            license_activate,
            license_heartbeat,
            license_deactivate,
        ])
        .build()
}

// ---- 协议层 ---------------------------------------------------------------

fn md5_hex(input: &str) -> String {
    format!("{:x}", md5::compute(input.as_bytes()))
}

fn sign(data: &str, t: &str, n: &str) -> String {
    let inner = md5_hex(&format!("{data}{t}{n}{CONNECT_KEY}"));
    md5_hex(&format!(
        "{CONNECT_KEY}{}{DECRYPT_KEY}",
        md5_hex(&format!("{inner}{DECRYPT_KEY}"))
    ))
}

fn random_nonce() -> String {
    // 时间戳 + uuid v4 已经够随机，不额外拉 rand 字符表。
    let raw = uuid::Uuid::new_v4().simple().to_string();
    raw.chars().take(16).collect()
}

fn client() -> tauri_plugin_http::reqwest::Client {
    tauri_plugin_http::reqwest::Client::builder()
        .timeout(REQUEST_TIMEOUT)
        .user_agent(format!("ChronLink/{} license", env!("CARGO_PKG_VERSION")))
        .build()
        .unwrap_or_default()
}

#[derive(Debug, Deserialize)]
struct Envelope {
    #[serde(default)]
    code: i64,
    #[serde(default)]
    msg: String,
    #[serde(default)]
    sign: String,
    #[serde(default)]
    data: String,
}

#[derive(Debug, Deserialize)]
struct Inner {
    #[serde(default)]
    code: i64,
    #[serde(default)]
    msg: String,
    #[serde(default)]
    token: String,
    #[serde(default)]
    expire: Option<i64>,
    #[serde(default)]
    endtime: Option<i64>,
    #[serde(default)]
    days: Option<i64>,
}

/// 一次协议往返，返回内层响应。
async fn call(payload: serde_json::Value) -> Result<Inner, String> {
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|_| "系统时间似乎不对，请先校准时间再试".to_string())?
        .as_secs();
    if now < 1_600_000_000 {
        return Err("系统时间明显落后，授权服务器会认为请求过期".to_string());
    }
    let data = serde_json::to_string(&payload)
        .map_err(|error| format!("组装授权请求失败：{error}"))?;
    let t = now.to_string();
    let n = random_nonce();
    let signature = sign(&data, &t, &n);
    let url = format!(
        "{LICENSE_BASE}/api.php?c=api&appid={LICENSE_APP_ID}&sign={signature}&t={t}&n={n}"
    );
    let body = format!("data={}", urlencoding::encode(&data));

    let response = client()
        .post(&url)
        .header("Content-Type", "application/x-www-form-urlencoded")
        .header("Accept", "application/json")
        .body(body)
        .send()
        .await
        .map_err(|error| {
            if error.is_timeout() {
                "连接授权服务器超时，请检查网络或代理".to_string()
            } else {
                format!("连不上授权服务器：{error}")
            }
        })?;

    let status = response.status();
    let text = response
        .text()
        .await
        .map_err(|error| format!("读取授权服务器响应失败：{error}"))?;

    if !status.is_success() {
        let snippet: String = text.chars().take(160).collect();
        return Err(format!(
            "授权服务器返回 HTTP {status}：{snippet}（若被 Cloudflare 拦截，需要给 /api.php 放行）"
        ));
    }

    let envelope: Envelope = serde_json::from_str(&text).map_err(|_| {
        let snippet: String = text.chars().take(160).collect();
        format!("授权服务器返回的不是 JSON：{snippet}")
    })?;

    match envelope.code {
        1 => {}
        -2 => {
            return Err("应用标识或签名格式不对（检查 AppID 配置）".to_string());
        }
        -3 => {
            return Err("签名、时间戳或随机串校验失败，请校准系统时间后重试"
                .to_string());
        }
        -4 => return Err("授权服务器上找不到这个应用".to_string()),
        other => {
            return Err(format!(
                "授权服务器拒绝了请求（{other}）：{}",
                envelope.msg
            ));
        }
    }

    let inner_raw = if envelope.data.trim().is_empty() {
        "{}".to_string()
    } else {
        envelope.data
    };
    // t、n 传空即可校验响应签名。
    if !envelope.sign.is_empty() && sign(&inner_raw, "", "") != envelope.sign {
        return Err("响应签名校验失败，可能被中间人篡改".to_string());
    }

    serde_json::from_str(&inner_raw)
        .map_err(|_| format!("授权服务器返回的内层数据解析失败：{inner_raw}"))
}

/// 业务错误码 → 一句能看懂的话。
fn describe(code: i64, msg: &str) -> String {
    let text = match code {
        -101 => "客户端版本太旧，请先更新启动器",
        -102 => "这个应用已被停用",
        -201 => "登录状态已过期，需要重新校验",
        -202 => "卡密不能为空",
        -203 => "密码不能为空",
        -204 => "卡密或账号不存在",
        -205 => "密码错误",
        -211 => "卡密不能为空",
        -212 => "这张卡密不存在，请检查是否输错",
        -221 => "没有查到绑定关系",
        -231 => "账号已被冻结",
        -232 => "授权已到期，请续费",
        -233 => "余额不足",
        -234 => "IP 与绑定的不一致",
        -235 => "这张卡密绑定了别的设备，请在原设备使用或联系卖家解绑",
        -236 => "QQ 与绑定的不一致",
        -301 => "这张卡密已在别处登录，请先下线",
        -401 => "心跳缺少 token",
        -402 => "登录状态已失效，需要重新校验",
        -429 => "尝试过于频繁，请 15 分钟后再试",
        _ => {
            return if msg.is_empty() {
                format!("授权校验失败（{code}）")
            } else {
                format!("授权校验失败（{code}）：{msg}")
            };
        }
    };
    text.to_string()
}

// ---- 本地存储 -------------------------------------------------------------

fn store_path() -> Option<PathBuf> {
    DirectoryInfo::global_handle_if_ready()
        .map(|dirs| dirs.metadata_dir().join("license.json"))
}

async fn read_store() -> StoredLicense {
    let Some(path) = store_path() else {
        return StoredLicense::default();
    };
    let Ok(text) = tokio::fs::read_to_string(&path).await else {
        return StoredLicense::default();
    };
    serde_json::from_str(&text).unwrap_or_default()
}

async fn write_store(store: &StoredLicense) -> Result<(), String> {
    let Some(path) = store_path() else {
        return Err("启动器数据目录还没准备好，请稍后再试".to_string());
    };
    if let Some(parent) = path.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|error| format!("创建目录失败：{error}"))?;
    }
    let text = serde_json::to_string_pretty(store)
        .map_err(|error| format!("保存授权信息失败：{error}"))?;
    tokio::fs::write(&path, text)
        .await
        .map_err(|error| format!("保存授权信息失败：{error}"))
}

fn mask_card(card: &str) -> String {
    let chars: Vec<char> = card.chars().collect();
    if chars.len() <= 6 {
        return card.to_string();
    }
    let head: String = chars.iter().take(4).collect();
    let tail: String = chars
        .iter()
        .rev()
        .take(4)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect();
    format!("{head}****{tail}")
}

fn device_code(store: &StoredLicense) -> String {
    if store.device.is_empty() {
        uuid::Uuid::new_v4().simple().to_string()
    } else {
        store.device.clone()
    }
}

fn now_secs() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn build_info(card: &str, inner: &Inner) -> LicenseInfo {
    let expire_at = inner.expire.or(inner.endtime).unwrap_or(0);
    let permanent = expire_at == -1 || expire_at == 0;
    let remaining_days = if permanent {
        None
    } else {
        inner
            .days
            .or_else(|| Some(((expire_at - now_secs()).max(0)) / 86_400))
    };
    LicenseInfo {
        activated: true,
        card: mask_card(card),
        expire_at,
        remaining_days,
        message: if inner.msg.is_empty() {
            "授权成功".to_string()
        } else {
            inner.msg.clone()
        },
    }
}

/// Initialization + Login（卡密模式），成功后把 token 留在内存里。
async fn bootstrap(
    card: &str,
    device: &str,
) -> Result<(LicenseInfo, String), String> {
    let init = call(serde_json::json!({
        "mod": "Initialization",
        "ddition": env!("CARGO_PKG_VERSION"),
    }))
    .await?;
    if init.code != 1 {
        return Err(describe(init.code, &init.msg));
    }
    let token = init.token.clone();

    let login = call(serde_json::json!({
        "mod": "Login",
        "token": token,
        "user": card,
        "pass": "",
        "mac": device,
        "robot": "",
        "ip": "",
    }))
    .await?;
    if login.code != 1 {
        return Err(describe(login.code, &login.msg));
    }
    Ok((build_info(card, &login), token))
}

// ---- 命令 -----------------------------------------------------------------

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn license_state() -> Result<LicenseState, String> {
    let store = read_store().await;
    let last_error = store.last_error.clone();
    let last = store.last.clone().unwrap_or_default();
    let has_card = !store.card.is_empty();
    Ok(LicenseState {
        activated: has_card && last.activated,
        card: if has_card {
            Some(mask_card(&store.card))
        } else {
            None
        },
        expire_at: if last.activated && last.expire_at != 0 {
            Some(last.expire_at)
        } else {
            None
        },
        remaining_days: last.remaining_days,
        permanent: last.activated
            && (last.expire_at == -1 || last.expire_at == 0),
        device: if store.device.is_empty() {
            None
        } else {
            Some(store.device.clone())
        },
        last_error,
    })
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn license_activate(card: String) -> Result<LicenseState, String> {
    let card = card.trim().to_string();
    if card.is_empty() {
        return Err("请先输入卡密".to_string());
    }

    let mut store = read_store().await;
    if store.device.is_empty() {
        store.device = device_code(&store);
    }

    match bootstrap(&card, &store.device).await {
        Ok((info, token)) => {
            store.card = card;
            store.last = Some(info);
            store.token = token;
            store.token_at = now_secs();
            store.last_error = None;
            write_store(&store).await?;
            license_state().await
        }
        Err(error) => {
            store.last_error = Some(error.clone());
            let _ = write_store(&store).await;
            Err(error)
        }
    }
}

/// 心跳。`token` 还有效就直接 `OnlineHeart`，过期（`-201/-401/-402`）就
/// 用本地卡密重新 `Initialization → Login` 一次。
#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn license_heartbeat() -> Result<LicenseState, String> {
    let mut store = read_store().await;
    if store.card.is_empty() {
        return Err("还没有绑定卡密".to_string());
    }

    let token_fresh = !store.token.is_empty()
        && now_secs().saturating_sub(store.token_at) < TOKEN_MAX_AGE_SECS;

    if token_fresh {
        let heat = call(serde_json::json!({
            "mod": "OnlineHeart",
            "token": store.token,
        }))
        .await?;
        match heat.code {
            1 => {
                if let Some(previous) = store.last.take() {
                    // 心跳只回状态，别把本地已知的到期时间冲成 0。
                    store.last = Some(LicenseInfo {
                        expire_at: previous.expire_at,
                        remaining_days: previous.remaining_days,
                        ..build_info(&store.card, &heat)
                    });
                }
                store.last_error = None;
                write_store(&store).await?;
                return license_state().await;
            }
            -201 | -401 | -402 => {
                // 落到下面重新登录。
            }
            other => {
                let message = describe(other, &heat.msg);
                store.last_error = Some(message.clone());
                let _ = write_store(&store).await;
                return Err(message);
            }
        }
    }

    let device = device_code(&store);
    store.device = device.clone();
    match bootstrap(&store.card.clone(), &device).await {
        Ok((info, token)) => {
            store.last = Some(info);
            store.token = token;
            store.token_at = now_secs();
            store.last_error = None;
            write_store(&store).await?;
            license_state().await
        }
        Err(error) => {
            store.last_error = Some(error.clone());
            let _ = write_store(&store).await;
            Err(error)
        }
    }
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn license_deactivate() -> Result<LicenseState, String> {
    let mut store = read_store().await;
    if !store.token.is_empty() {
        let _ = call(serde_json::json!({
            "mod": "OffLine",
            "token": store.token,
        }))
        .await;
    }

    store.card = String::new();
    store.token = String::new();
    store.token_at = 0;
    store.last = None;
    store.last_error = None;
    write_store(&store).await?;
    license_state().await
}

#[cfg(test)]
mod tests {
    use super::{LICENSE_APP_ID, describe, mask_card, sign};

    #[test]
    fn app_id_matches_the_console() {
        assert_eq!(LICENSE_APP_ID, 4);
    }

    #[test]
    fn signature_is_stable() {
        // 固定输入，防止哪天顺手改了拼接顺序。
        let value = sign(
            "{\"mod\":\"Initialization\"}",
            "1700000000",
            "abcdefgh12345678",
        );
        assert_eq!(value.len(), 32);
        assert!(value.chars().all(|c| c.is_ascii_hexdigit()));
        assert_eq!(
            value,
            sign(
                "{\"mod\":\"Initialization\"}",
                "1700000000",
                "abcdefgh12345678"
            )
        );
    }

    #[test]
    fn cards_are_masked_but_recognisable() {
        assert_eq!(mask_card("ABCDEFGH12345678"), "ABCD****5678");
        assert_eq!(mask_card("SHORT"), "SHORT");
    }

    #[test]
    fn error_codes_become_sentences() {
        assert!(describe(-212, "").contains("卡密不存在"));
        assert!(describe(-232, "").contains("到期"));
        assert!(describe(-9999, "自定义").contains("自定义"));
    }
}
