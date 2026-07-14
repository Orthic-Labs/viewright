use rightkit_tauri::{DeviceService, SecureStore};

pub(crate) fn get_or_create_device<S>(service: &DeviceService<S>) -> Result<String, String>
where
    S: SecureStore<String>,
{
    service.get_or_create().map_err(|error| error.message)
}

#[cfg(test)]
mod tests {
    use super::get_or_create_device;
    use rightkit_tauri::{DeviceService, SecureStore};
    use std::sync::Mutex;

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
    fn app_device_entrypoint_delegates_to_shared_atomic_service() {
        let service = DeviceService::new(MemoryStore::new(None::<String>));
        let created = get_or_create_device(&service).expect("shared service should create a UUID");
        let loaded = get_or_create_device(&service).expect("shared service should retain the UUID");

        assert_eq!(created, loaded);
        assert_eq!(&created[14..15], "4");
        assert!(matches!(&created[19..20], "8" | "9" | "a" | "b"));
    }
}
