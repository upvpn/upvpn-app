//! Where the API is on the network.
//!
//! While a tunnel is being set up or has failed, the firewall blocks everything but one
//! endpoint the daemon may still reach (and DNS with it). The daemon gives the API's address
//! as that endpoint, and requests then go to that address: see [`ApiResolver`].

use std::{
    net::{IpAddr, SocketAddr},
    sync::RwLock,
    time::Duration,
};

use reqwest::dns::{Addrs, Name, Resolve, Resolving};

const RESOLVE_TIMEOUT: Duration = Duration::from_secs(3);

static PINNED: RwLock<Option<(String, IpAddr)>> = RwLock::new(None);

/// Host and port of the API, from the configured base url
pub fn api_host_port() -> Option<(String, u16)> {
    let url = reqwest::Url::parse(upvpn_config::config().rest_api_host_port()).ok()?;
    Some((url.host_str()?.to_owned(), url.port_or_known_default()?))
}

/// The address of the API that requests fall back to when it cannot be resolved
pub fn pinned() -> Option<IpAddr> {
    PINNED
        .read()
        .ok()
        .and_then(|pinned| pinned.as_ref().map(|(_, ip)| *ip))
}

/// Pins an address of the API known from before, the one saved when the host was last
/// resolved: requests fall back to it, and it is the one let through the firewall, until
/// the host is resolved again.
pub fn pin(host: String, ip: IpAddr) {
    if let Ok(mut pinned) = PINNED.write() {
        *pinned = Some((host, ip));
    }
}

/// Resolves the API's host and pins the IPv4 address found: the one to let through the
/// firewall. None when it cannot be resolved now, the address pinned earlier then stays.
pub async fn resolve_and_pin() -> Option<SocketAddr> {
    let (host, port) = api_host_port()?;

    let resolved = tokio::time::timeout(
        RESOLVE_TIMEOUT,
        tokio::net::lookup_host((host.as_str(), port)),
    )
    .await
    .ok()?
    .ok()?;
    let addrs: Vec<SocketAddr> = resolved.filter(SocketAddr::is_ipv4).collect();

    // the pinned address is kept while the host still resolves to it
    let addr = match pinned() {
        Some(ip) if addrs.iter().any(|addr| addr.ip() == ip) => SocketAddr::new(ip, port),
        _ => *addrs.first()?,
    };

    if let Ok(mut pinned) = PINNED.write() {
        *pinned = Some((host, addr.ip()));
    }

    Some(addr)
}

/// Resolves with the resolver of the OS, with the pinned address of the API first: the one
/// address that is reachable when the firewall blocks. When the host cannot be resolved
/// (DNS is blocked too), the pinned address alone.
pub(crate) struct ApiResolver;

impl Resolve for ApiResolver {
    fn resolve(&self, name: Name) -> Resolving {
        Box::pin(async move {
            let host = name.as_str().to_owned();
            let pinned = PINNED
                .read()
                .ok()
                .and_then(|pinned| pinned.clone())
                .filter(|(pinned_host, _)| pinned_host.eq_ignore_ascii_case(&host))
                // port 0: replaced with the port of the request
                .map(|(_, ip)| SocketAddr::new(ip, 0));

            // No longer than RESOLVE_TIMEOUT, which is less than the time a request has to
            // connect: where the firewall drops the lookup instead of refusing it, the
            // pinned address is still tried.
            let resolved = tokio::time::timeout(
                RESOLVE_TIMEOUT,
                tokio::net::lookup_host((host.as_str(), 0)),
            )
            .await
            .unwrap_or_else(|_| {
                Err(std::io::Error::new(
                    std::io::ErrorKind::TimedOut,
                    format!("resolving {host} timed out"),
                ))
            });

            let addrs = match resolved {
                Ok(resolved) => order(resolved.collect(), pinned),
                Err(err) => match pinned {
                    Some(pinned) => vec![pinned],
                    None => return Err(err.into()),
                },
            };

            Ok(Box::new(addrs.into_iter()) as Addrs)
        })
    }
}

/// The pinned address first when the host still resolves to it, last otherwise: a stale
/// one must not delay requests while the network is open, and is still tried in the end.
fn order(mut addrs: Vec<SocketAddr>, pinned: Option<SocketAddr>) -> Vec<SocketAddr> {
    let Some(pinned) = pinned else {
        return addrs;
    };

    match addrs.iter().position(|addr| addr.ip() == pinned.ip()) {
        Some(position) => addrs.swap(0, position),
        None => addrs.push(pinned),
    }

    addrs
}

#[cfg(test)]
mod tests {
    use super::*;

    fn addr(ip: &str) -> SocketAddr {
        SocketAddr::new(ip.parse().unwrap(), 0)
    }

    #[test]
    fn pinned_address_is_first_when_resolved_and_last_when_not() {
        let resolved = vec![addr("192.0.2.1"), addr("192.0.2.2")];

        assert_eq!(order(resolved.clone(), None), resolved);
        assert_eq!(
            order(resolved.clone(), Some(addr("192.0.2.2"))),
            vec![addr("192.0.2.2"), addr("192.0.2.1")]
        );
        assert_eq!(
            order(resolved, Some(addr("192.0.2.9"))),
            vec![addr("192.0.2.1"), addr("192.0.2.2"), addr("192.0.2.9")]
        );
    }
}
