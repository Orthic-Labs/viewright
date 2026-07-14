use rightkit_license::Entitlement;
use rightkit_tauri::{
    AuthorizationService, DeviceService, LicenseRecord, LicenseRequirement, SecureStore,
};

pub(crate) fn get_or_create_device<S>(service: &DeviceService<S>) -> Result<String, String>
where
    S: SecureStore<String>,
{
    service.get_or_create().map_err(|error| error.message)
}

pub(crate) fn authorize_pro<R, L, D>(
    licenses: &L,
    devices: &DeviceService<D>,
    public_key: &[u8; 32],
    expected_app: &str,
) -> Option<Entitlement>
where
    R: LicenseRecord,
    L: SecureStore<R>,
    D: SecureStore<String>,
{
    AuthorizationService::new(licenses, devices, public_key, expected_app)
        .authorize(LicenseRequirement::pro())
        .ok()
}

#[cfg(test)]
mod tests {
    use super::{authorize_pro, get_or_create_device};
    use rightkit_tauri::{DeviceService, LicenseRecord, SecureStore};
    use std::sync::Mutex;

    const VECTOR_PUBKEY: [u8; 32] = [
        108, 142, 220, 5, 154, 87, 124, 180, 244, 31, 25, 204, 0, 155, 84, 165, 16, 227, 134, 87,
        61, 66, 199, 238, 168, 219, 128, 145, 39, 235, 80, 211,
    ];
    const VECTOR_TOKEN: &str = "eyJ2IjoyLCJpZCI6ImxpY18xIiwiYXBwIjoiaGVhcmRyaWdodCIsInRpZXIiOiJwcm8iLCJmZWF0dXJlcyI6WyJ3YWtlX3dvcmQiLCJ2b2ljZV9jb21tYW5kcyJdLCJkZXZpY2VfaWQiOiJkZXYtMSIsImlhdCI6MTAwMCwiZXhwIjo5OTk5OTk5OTk5fQ.JNmWEwG16VehpwJz9SooQIia0k1Ht0c150jca86h7sAnFj9tKuPO8yZhfyR48vx3Yd_03RQyYYtbKm08TCgsBg";

    #[derive(Clone)]
    struct TestLicense(Option<String>);

    impl LicenseRecord for TestLicense {
        fn signed_token(&self) -> Option<&str> {
            self.0.as_deref()
        }
    }

    struct MemoryStore<T>(Mutex<Option<T>>);

    impl<T> MemoryStore<T> {
        fn new(value: Option<T>) -> Self {
            Self(Mutex::new(value))
        }
    }

    impl<T: Clone> SecureStore<T> for MemoryStore<T> {
        fn get(&self) -> Result<Option<T>, String> {
            Ok(self.0.lock().unwrap().clone())
        }

        fn set(&self, value: &T) -> Result<(), String> {
            *self.0.lock().unwrap() = Some(value.clone());
            Ok(())
        }

        fn delete(&self) -> Result<(), String> {
            *self.0.lock().unwrap() = None;
            Ok(())
        }
    }

    #[test]
    fn shared_authorization_requires_pro_and_authoritative_native_device() {
        let licenses = MemoryStore::new(Some(TestLicense(Some(VECTOR_TOKEN.to_string()))));
        let matching = DeviceService::new(MemoryStore::new(Some("dev-1".to_string())));
        let copied = DeviceService::new(MemoryStore::new(Some("copied-device".to_string())));

        assert!(authorize_pro(&licenses, &matching, &VECTOR_PUBKEY, "heardright").is_some());
        assert!(authorize_pro(&licenses, &copied, &VECTOR_PUBKEY, "heardright").is_none());
    }

    #[test]
    fn missing_license_or_device_fails_closed() {
        let no_license = MemoryStore::<TestLicense>::new(None);
        let license = MemoryStore::new(Some(TestLicense(Some(VECTOR_TOKEN.to_string()))));
        let no_device = DeviceService::new(MemoryStore::<String>::new(None));
        let device = DeviceService::new(MemoryStore::new(Some("dev-1".to_string())));

        assert!(authorize_pro(&no_license, &device, &VECTOR_PUBKEY, "heardright").is_none());
        assert!(authorize_pro(&license, &no_device, &VECTOR_PUBKEY, "heardright").is_none());
    }

    #[test]
    fn app_device_entrypoint_delegates_to_shared_atomic_service() {
        let service = DeviceService::new(MemoryStore::new(None::<String>));
        let created = get_or_create_device(&service).expect("shared service should create a UUID");
        let loaded = get_or_create_device(&service).expect("shared service should retain the UUID");

        assert_eq!(created, loaded);
        assert_eq!(&created[14..15], "4");
        assert!(matches!(&created[19..20], "8" | "9" | "a" | "b"));
    }
}
