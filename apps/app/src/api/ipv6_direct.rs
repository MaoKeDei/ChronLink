//! 公网 IPv6 直连联机。
//!
//! 陶瓦这类中继方案依赖上游节点，节点一挂玩家就只能看到一个红叉。国内移动、
//! 联通、电信的家宽普遍已经下发公网 IPv6，双方都能出公网 IPv6 时，房主把端口
//! 一放行、房客直接连 `[地址]:端口` 就行，不需要任何中继。
//!
//! 这里只做两件事：读出本机对外的 IPv6 地址（拼出可分享的地址），以及探测
//! 一个 `[地址]:端口` 能不能连上。防火墙放不放行没法从本机判断，只能提示。

use crate::api::Result;
use serde::Serialize;
use std::net::{Ipv6Addr, SocketAddr, TcpListener, TcpStream, UdpSocket};
use std::time::Duration;

const PROBE_TIMEOUT: Duration = Duration::from_secs(4);

/// 探测对外地址时用的目标。只是让内核选一条 IPv6 出口路由，不会真的发包。
const ROUTE_PROBE_TARGETS: [&str; 2] = ["2400:3200::1", "2001:4860:4860::8888"];

pub fn init<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("ipv6_direct")
        .invoke_handler(tauri::generate_handler![
            ipv6_direct_local,
            ipv6_direct_probe,
        ])
        .build()
}

#[derive(Debug, Clone, Serialize)]
pub struct Ipv6LocalInfo {
    /// 本机能不能出公网 IPv6。
    pub available: bool,
    /// 对外 IPv6 地址（不带方括号）。
    pub address: Option<String>,
    /// 可以直接发给朋友的 `[地址]:端口`。
    pub share_address: Option<String>,
    pub port: u16,
    /// 端口当前没有被本机程序占用，说明游戏可能还没开服。
    pub port_free: bool,
}

/// 读出本机对外的 IPv6。找一条 IPv6 默认路由，让内核告诉我们源地址；
/// 只有全球单播地址（2000::/3）才算能用。
fn local_public_ipv6() -> Option<Ipv6Addr> {
    for target in ROUTE_PROBE_TARGETS {
        let Ok(socket) = UdpSocket::bind("[::]:0") else {
            continue;
        };
        let Ok(remote) = format!("[{target}]:53").parse::<SocketAddr>() else {
            continue;
        };
        if socket.connect(remote).is_err() {
            continue;
        }
        if let Ok(SocketAddr::V6(local)) = socket.local_addr()
            && is_public_ipv6(*local.ip())
        {
            return Some(*local.ip());
        }
    }
    None
}

/// 全球单播 `2000::/3`，排除回环、链路本地和 ULA。
fn is_public_ipv6(address: Ipv6Addr) -> bool {
    (address.segments()[0] & 0xe000) == 0x2000 && !address.is_loopback()
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn ipv6_direct_local(port: Option<u16>) -> Result<Ipv6LocalInfo> {
    let port = port.unwrap_or(25565);
    Ok(tokio::task::spawn_blocking(move || {
        let address = local_public_ipv6();
        let port_free =
            TcpListener::bind((Ipv6Addr::UNSPECIFIED, port)).is_ok();
        Ipv6LocalInfo {
            available: address.is_some(),
            address: address.map(|value| value.to_string()),
            share_address: address.map(|value| format!("[{value}]:{port}")),
            port,
            port_free,
        }
    })
    .await
    .map_err(std::io::Error::other)?)
}

#[derive(Debug, Clone, Serialize)]
pub struct Ipv6ProbeResult {
    pub ok: bool,
    pub host: String,
    pub port: u16,
    pub detail: String,
}

/// 解析 `[2408::1]:25565`、`2408::1:25565` 或纯地址（默认 25565）。
fn parse_endpoint(input: &str) -> Option<(Ipv6Addr, u16)> {
    let trimmed = input.trim();
    let (host, port) = if let Some(rest) = trimmed.strip_prefix('[') {
        let (host, tail) = rest.split_once(']')?;
        let port = match tail.strip_prefix(':') {
            Some(port) if !port.is_empty() => port.parse().ok()?,
            Some(_) => return None,
            None => 25565,
        };
        (host, port)
    } else if trimmed.parse::<Ipv6Addr>().is_ok() {
        (trimmed, 25565)
    } else {
        let (host, port) = trimmed.rsplit_once(':')?;
        (host, port.parse().ok()?)
    };
    let address = host.parse::<Ipv6Addr>().ok()?;
    Some((address, port))
}

#[tracing::instrument(skip_all, level = "info")]
#[tauri::command]
pub async fn ipv6_direct_probe(address: String) -> Result<Ipv6ProbeResult> {
    let Some((host, port)) = parse_endpoint(&address) else {
        return Ok(Ipv6ProbeResult {
            ok: false,
            host: address.clone(),
            port: 0,
            detail: "地址格式不对，应该是 [2408:...]:25565".to_string(),
        });
    };
    let target = SocketAddr::new(host.into(), port);
    let (ok, detail) = tokio::task::spawn_blocking(move || {
        match TcpStream::connect_timeout(&target, PROBE_TIMEOUT) {
            Ok(_) => (
                true,
                "端口通了，可以直接进游戏".to_string(),
            ),
            Err(error) => (
                false,
                format!("连不上：{error}。检查房主是否开服、路由器和防火墙是否放行 {port}"),
            ),
        }
    })
    .await
    .map_err(std::io::Error::other)?;
    Ok(Ipv6ProbeResult {
        ok,
        host: host.to_string(),
        port,
        detail,
    })
}

#[cfg(test)]
mod tests {
    use super::parse_endpoint;

    #[test]
    fn parses_bracketed_and_bare_ipv6_endpoints() {
        assert_eq!(
            parse_endpoint("[2408:8207::1]:25565")
                .map(|(host, port)| (host.to_string(), port)),
            Some(("2408:8207::1".to_string(), 25565))
        );
        assert_eq!(
            parse_endpoint("2408:8207::1").map(|(_, port)| port),
            Some(25565)
        );
        assert!(parse_endpoint("[::1]").is_some());
        assert!(parse_endpoint("[2408:8207::1]:").is_none());
        assert!(parse_endpoint("not-an-address").is_none());
    }
}
