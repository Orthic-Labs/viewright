/// Directory-name component shared by the app's on-disk locations (data dir, local-data dir,
/// temp dir, WebView2 profile). Debug builds use an isolated `ViewRightDev` namespace so dev
/// runs never touch the installed app's data.
pub(crate) fn app_data_namespace() -> &'static str {
    if cfg!(debug_assertions) {
        "ViewRightDev"
    } else {
        "ViewRight"
    }
}
