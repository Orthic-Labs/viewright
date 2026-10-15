use rightkit_device::{DeviceService, SecureStore};

pub(crate) fn get_or_create_device<S>(service: &DeviceService<S>) -> Result<String, String>
where
    S: SecureStore<String>,
{
    service.get_or_create().map_err(|error| error.message)
}
