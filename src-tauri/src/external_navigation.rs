use tauri::Url;

const BROKER_HOST: &str = "open.viewright.invalid";

fn allowed_target(target: &str) -> bool {
    let lower = target.trim_start().to_ascii_lowercase();
    lower.starts_with("http://") || lower.starts_with("https://") || lower.starts_with("mailto:")
}

pub fn broker_target(url: &Url) -> Option<String> {
    if url.scheme() != "https" || url.host_str() != Some(BROKER_HOST) {
        return None;
    }
    let target = url
        .query_pairs()
        .find_map(|(key, value)| (key == "target").then(|| value.into_owned()))?;
    allowed_target(&target).then_some(target)
}

pub fn plugin<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("external-navigation")
        .on_navigation(|_webview, url| {
            let Some(target) = broker_target(url) else {
                return true;
            };
            if let Err(error) = opener::open(&target) {
                crate::logs::record_detail(
                    "external_navigation_failed",
                    rightkit_logs::Level::Error,
                    error.to_string(),
                );
            }
            false
        })
        .build()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_only_allowlisted_broker_targets() {
        let http = Url::parse(
            "https://open.viewright.invalid/?target=https%3A%2F%2Fexample.com%2Fdocs%3Fx%3D1",
        )
        .unwrap();
        assert_eq!(
            broker_target(&http).as_deref(),
            Some("https://example.com/docs?x=1")
        );

        let script = Url::parse(
            "https://open.viewright.invalid/?target=javascript%3Aalert%281%29",
        )
        .unwrap();
        assert_eq!(broker_target(&script), None);

        let unrelated = Url::parse("https://example.com/?target=https%3A%2F%2Fsafe.test").unwrap();
        assert_eq!(broker_target(&unrelated), None);
    }
}
