use rightkit_tauri_shell::nav::{NavDecision, NavPolicy};
use rightkit_tauri_shell::opener::{open_checked, SystemOpener};
use tauri::Url;

const BROKER_HOST: &str = "open.viewright.invalid";

fn policy() -> NavPolicy {
    NavPolicy {
        broker_host: Some(BROKER_HOST.to_string()),
        ..NavPolicy::default()
    }
}

fn is_broker(url: &Url) -> bool {
    url.scheme() == "https" && url.host_str() == Some(BROKER_HOST)
}

pub fn plugin<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    let policy = policy();
    tauri::plugin::Builder::new("external-navigation")
        .on_navigation(move |_webview, url| {
            // Only the broker host is intercepted; every other navigation is left to Tauri.
            if !is_broker(url) {
                return true;
            }
            if let NavDecision::External { url: target } = policy.decide(url) {
                if let Err(error) = open_checked(&SystemOpener, &target) {
                    crate::logs::record_detail(
                        "external_navigation_failed",
                        rightkit_logs::Level::Error,
                        error,
                    );
                }
            }
            false
        })
        .build()
}
