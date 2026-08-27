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
fn denies_ungranted_existing_file() {
    let path = fixture("denied.txt");
    std::fs::write(&path, "secret").unwrap();
    let broker = PathBroker::default();
    assert!(broker
        .require_existing_file(path.to_str().unwrap())
        .is_err());
}

#[test]
fn grants_and_requires_existing_file() {
    let path = fixture("allowed.txt");
    std::fs::write(&path, "ok").unwrap();
    let broker = PathBroker::default();
    let granted = broker.grant_existing_file_path(&path).unwrap();
    assert_eq!(
        broker
            .require_existing_file(path.to_str().unwrap())
            .unwrap(),
        granted
    );
}

#[test]
fn grants_new_save_target_by_canonical_parent() {
    let path = fixture("new-save-target.txt");
    let _ = std::fs::remove_file(&path);
    let broker = PathBroker::default();
    let granted = broker.grant_save_target_path(&path).unwrap();
    assert!(granted.ends_with("new-save-target.txt"));
    assert_eq!(
        broker.require_write_target(path.to_str().unwrap()).unwrap(),
        granted
    );
}

#[cfg(windows)]
#[test]
fn path_string_preserves_unc_share_prefix() {
    assert_eq!(
        path_to_string(&PathBuf::from(r"\\?\UNC\server\share\file.md")),
        r"\\server\share\file.md"
    );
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
fn known_tokens_are_random_not_sequential() {
    let path = fixture("known-random-token.txt");
    std::fs::write(&path, "ok").unwrap();
    let broker = PathBroker::default();
    let first = broker
        .register_known_existing_path(path.to_str().unwrap())
        .unwrap();
    let second = broker
        .register_known_existing_path(path.to_str().unwrap())
        .unwrap();
    assert_ne!(first, second);
    assert!(has_random_hex_suffix(&first, "known:"));
    assert!(has_random_hex_suffix(&second, "known:"));
}

#[test]
fn revoke_removes_authorization() {
    let path = fixture("revoke.txt");
    std::fs::write(&path, "ok").unwrap();
    let broker = PathBroker::default();
    let granted = broker.grant_existing_file_path(&path).unwrap();
    assert!(broker.require_existing_file(path.to_str().unwrap()).is_ok());
    broker.revoke_path(&granted).unwrap();
    assert!(broker
        .require_existing_file(path.to_str().unwrap())
        .is_err());
    // Re-granting after revoke works (revoke does not forbid the path permanently).
    broker.grant_existing_file_path(&path).unwrap();
    assert!(broker.require_existing_file(path.to_str().unwrap()).is_ok());
}

#[cfg(windows)]
#[test]
fn revoke_matches_windows_case_variants() {
    let path = fixture("revoke-case.txt");
    std::fs::write(&path, "ok").unwrap();
    let broker = PathBroker::default();
    let granted = broker.grant_existing_file_path(&path).unwrap();
    let variant = granted.to_uppercase();
    broker.revoke_path(&variant).unwrap();
    assert!(broker
        .require_existing_file(path.to_str().unwrap())
        .is_err());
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
fn stream_token_requires_a_live_broker_grant() {
    let path = fixture("ungranted-stream-token.pdf");
    std::fs::write(&path, "%PDF-1.7\n").unwrap();
    let broker = PathBroker::default();
    assert!(broker.grant_stream_token(path.to_str().unwrap()).is_err());
}

#[test]
fn repeated_stream_grant_reuses_live_random_token_until_revoke() {
    let path = fixture("stream-random-token.pdf");
    std::fs::write(&path, "%PDF-1.7\n").unwrap();
    let broker = PathBroker::default();
    let granted = broker.grant_existing_file_path(&path).unwrap();
    let first = broker.grant_stream_token(&granted).unwrap();
    let second = broker.grant_stream_token(&granted).unwrap();
    assert_eq!(first, second);
    assert!(has_random_hex_suffix(&first, "stream-"));
    assert_eq!(
        broker.resolve_stream_token(&first).unwrap().path,
        std::fs::canonicalize(&path).unwrap()
    );
}

#[test]
fn known_token_is_one_shot() {
    let path = fixture("one-shot-token.txt");
    std::fs::write(&path, "ok").unwrap();
    let broker = PathBroker::default();
    let token = broker
        .register_known_existing_path(path.to_str().unwrap())
        .unwrap();
    assert!(broker.grant_known_token(&token).is_ok()); // first use succeeds
    assert!(broker.grant_known_token(&token).is_err()); // replay is rejected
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

#[test]
fn site_root_refuses_a_file_path() {
    let path = fixture("not-a-site-root.txt");
    std::fs::write(&path, "x").unwrap();
    let broker = PathBroker::default();
    assert!(broker.grant_site_root(&path).is_err());
}
