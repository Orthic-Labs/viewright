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
fn stream_tokens_are_random_not_sequential() {
    let path = fixture("stream-random-token.pdf");
    std::fs::write(&path, "%PDF-1.7\n").unwrap();
    let broker = PathBroker::default();
    let granted = broker.grant_existing_file_path(&path).unwrap();
    let first = broker.grant_stream_token(&granted).unwrap();
    let second = broker.grant_stream_token(&granted).unwrap();
    assert_ne!(first, second);
    assert!(has_random_hex_suffix(&first, "stream-"));
    assert!(has_random_hex_suffix(&second, "stream-"));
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
