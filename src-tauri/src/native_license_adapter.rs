use rightkit_credentials::Store;
use rightkit_device::{credentials::CredentialStore, DeviceService, SecureStore};

/// Device-id slot adapter that upgrades the retired adapter's value shape in place.
///
/// The retired ViewRight adapter stored `{"id":"<id>"}` in the keychain slot; the published
/// `CredentialStore` stores the bare id. Handing the old slot straight to the published store
/// would adopt the JSON text as the device id and rebind licences. On read, a legacy JSON value is
/// parsed, the slot is rewritten once as the bare id, and that same id is returned. A bare value
/// passes through untouched. Every other operation delegates.
///
/// A value that looks like JSON (starts with `{`) but does not parse to a nonempty string `id`
/// fails closed: guessing would either adopt junk as the device id or mint a new one and silently
/// rebind the licence, so the caller gets an error and the slot is left unchanged.
struct LegacyJsonDeviceStore {
    inner: CredentialStore,
}

#[derive(serde::Deserialize)]
struct LegacyDeviceId {
    id: String,
}

impl SecureStore<String> for LegacyJsonDeviceStore {
    fn get(&self) -> Result<Option<String>, String> {
        let Some(raw) = self.inner.get()? else {
            return Ok(None);
        };
        if !raw.trim_start().starts_with('{') {
            return Ok(Some(raw));
        }
        let legacy: LegacyDeviceId = serde_json::from_str(&raw)
            .map_err(|error| format!("stored device id is malformed: {error}"))?;
        let id = legacy.id.trim().to_owned();
        if id.is_empty() {
            return Err("stored device id is malformed: empty id".to_string());
        }
        self.inner.set(&id)?;
        Ok(Some(id))
    }

    fn set(&self, value: &String) -> Result<(), String> {
        self.inner.set(value)
    }

    fn delete(&self) -> Result<(), String> {
        self.inner.delete()
    }

    fn set_if_absent(&self, value: &String) -> Result<bool, String> {
        self.inner.set_if_absent(value)
    }
}

/// Gets or atomically creates the device id in the published credential-backed device store.
/// `store` carries ViewRight's namespace and, in test or debug builds, the in-memory back end.
pub(crate) fn get_or_create_device(store: Store, account: &str) -> Result<String, String> {
    let credential = CredentialStore::new(store, account).map_err(|error| error.to_string())?;
    DeviceService::new(LegacyJsonDeviceStore { inner: credential })
        .get_or_create()
        .map_err(|error| error.message)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rightkit_credentials::{Config, MemoryBackend, Namespace, Secret};
    use std::sync::Arc;

    const ACCOUNT: &str = "device-id";

    fn fresh_store() -> Store {
        let namespace = Namespace::new("cc.viewright.device.legacy-test").expect("namespace");
        Store::open(Config::new(namespace).backend(Arc::new(MemoryBackend::new())))
    }

    fn put(store: &Store, raw: &str) {
        store
            .set(ACCOUNT, &Secret::from_bytes(raw.as_bytes().to_vec()))
            .expect("seed slot");
    }

    fn raw(store: &Store) -> Option<String> {
        store
            .get(ACCOUNT)
            .expect("read slot")
            .map(|secret| secret.expose_str().expect("utf8").to_owned())
    }

    /// Legacy `{"id":…}` is rewritten once to the bare id with the same identity; a bare id is
    /// left alone; a malformed JSON-looking value fails closed and is never rewritten or replaced.
    #[test]
    fn legacy_device_id_codec_preserves_identity() {
        let store = fresh_store();
        put(&store, r#"{"id":"abc123"}"#);
        assert_eq!(
            get_or_create_device(store.clone(), ACCOUNT).unwrap(),
            "abc123"
        );
        assert_eq!(raw(&store).as_deref(), Some("abc123"));
        assert_eq!(
            get_or_create_device(store.clone(), ACCOUNT).unwrap(),
            "abc123"
        );

        let store = fresh_store();
        put(&store, "bare-id-42");
        assert_eq!(
            get_or_create_device(store.clone(), ACCOUNT).unwrap(),
            "bare-id-42"
        );
        assert_eq!(raw(&store).as_deref(), Some("bare-id-42"));

        for bad in [r#"{"id":"#, r#"{"other":"x"}"#, r#"{"id":"  "}"#] {
            let store = fresh_store();
            put(&store, bad);
            assert!(
                get_or_create_device(store.clone(), ACCOUNT).is_err(),
                "{bad}"
            );
            assert_eq!(raw(&store).as_deref(), Some(bad));
        }
    }
}
