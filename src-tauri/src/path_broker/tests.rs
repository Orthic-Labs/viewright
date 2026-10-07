use super::*;
use std::path::PathBuf;

fn fixture(name: &str) -> PathBuf {
    let dir = std::env::current_dir()
        .unwrap()
        .join("target")
        .join("path-broker-tests");
    std::fs::create_dir_all(&dir).unwrap();
    dir.join(name)
}
fn has_random_hex_suffix(token: &str, prefix: &str) -> bool {
    let Some(suffix) = token.strip_prefix(prefix) else {
        return false;
    };
    suffix.len() == 32 && suffix.chars().all(|c| c.is_ascii_hexdigit())
}

#[test]
fn known_token_does_not_grant_until_exchanged() {
    let path = fixture("known-token.txt");
    std::fs::write(&path, "ok").unwrap();
    let broker = PathBroker::default();
    let token = broker
        .register_known_existing_path(path.to_str().unwrap())
        .unwrap();
    assert!(broker
        .require_existing_file(path.to_str().unwrap())
        .is_err());
    let granted = broker.grant_known_token(&token).unwrap();
    assert_eq!(
        broker
            .require_existing_file(path.to_str().unwrap())
            .unwrap(),
        granted
    );
}

#[test]
fn stored_known_paths_are_canonicalized_before_granting() {
    let dir = fixture("known-canonical-dir");
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("known-canonical.txt");
    std::fs::write(&path, "ok").unwrap();
    let non_canonical = dir
        .join("..")
        .join("known-canonical-dir")
        .join("known-canonical.txt");
    let broker = PathBroker::default();

    let token = broker
        .register_known_stored_path(non_canonical.to_str().unwrap())
        .unwrap();
    let granted = broker.grant_known_token(&token).unwrap();

    assert_eq!(
        broker
            .require_existing_file(path.to_str().unwrap())
            .unwrap(),
        granted
    );
}

#[test]
fn stream_token_is_revoked_with_path_and_not_revived_by_reopen() {
    let path = fixture("stream-token.pdf");
    std::fs::write(&path, "%PDF-1.7\n").unwrap();
    let broker = PathBroker::default();
    let granted = broker.grant_existing_file_path(&path).unwrap();
    let token = broker.grant_stream_token(&granted).unwrap();
    assert_eq!(
        broker.resolve_stream_token(&token).unwrap().path,
        std::fs::canonicalize(&path).unwrap()
    );

    broker.revoke_path(&granted).unwrap();
    assert!(broker.resolve_stream_token(&token).is_err());

    broker.grant_existing_file_path(&path).unwrap();
    assert!(broker.require_existing_file(path.to_str().unwrap()).is_ok());
    assert!(broker.resolve_stream_token(&token).is_err());
}

#[test]
fn site_root_token_resolves_until_revoked() {
    let dir = std::env::temp_dir().join("viewright-site-root-broker-test");
    std::fs::create_dir_all(&dir).unwrap();
    let broker = PathBroker::default();
    let token = broker.grant_site_root(&dir).unwrap();
    assert!(has_random_hex_suffix(&token, "site-"));
    assert_eq!(
        broker.resolve_site_root(&token).unwrap(),
        std::fs::canonicalize(&dir).unwrap()
    );
    broker.revoke_site_root(&token).unwrap();
    // A closed tab's URLs must die with it: the same token never resolves again.
    assert!(broker.resolve_site_root(&token).is_err());
    broker.revoke_site_root(&token).unwrap(); // idempotent
}

#[test]
fn site_root_grant_is_not_a_file_grant() {
    let dir = std::env::temp_dir().join("viewright-site-root-not-file-grant");
    std::fs::create_dir_all(&dir).unwrap();
    let secret = dir.join("secret.txt");
    std::fs::write(&secret, "s").unwrap();
    let broker = PathBroker::default();
    broker.grant_site_root(&dir).unwrap();
    // Granting a site root widens only the containment-checked, MIME-allowlisted site protocol.
    // It must NOT make arbitrary files inside the tree readable through the document commands.
    assert!(broker
        .require_existing_file(secret.to_str().unwrap())
        .is_err());
}

#[test]
fn two_tabs_on_one_root_get_independent_tokens() {
    let dir = std::env::temp_dir().join("viewright-site-root-independent");
    std::fs::create_dir_all(&dir).unwrap();
    let broker = PathBroker::default();
    let tab_a = broker.grant_site_root(&dir).unwrap();
    let tab_b = broker.grant_site_root(&dir).unwrap();
    assert_ne!(tab_a, tab_b);

    broker.revoke_site_root(&tab_a).unwrap();

    // Closing one tab must not tear down another tab still open on the same project. Sharing one
    // token per directory would have done exactly that.
    assert!(broker.resolve_site_root(&tab_a).is_err());
    assert!(broker.resolve_site_root(&tab_b).is_ok());
}
