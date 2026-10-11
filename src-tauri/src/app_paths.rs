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

/// Root every on-disk location is forced under while the crate's own tests run. No test may read
/// or write the user's real data, config, cache or log folders, so in a test binary the resolvers
/// below never ask the operating system: they answer with a per-process temp folder. This is a
/// property of the build, not something each test has to remember.
#[cfg(test)]
pub(crate) fn test_root() -> std::path::PathBuf {
    std::env::temp_dir().join(format!("viewright-test-{}", std::process::id()))
}

/// A debug qa-native build takes its folders from this key, so a real-app QA run stays inside its
/// workspace. Windows resolves the real folders through the known-folder API and ignores a
/// redirected HOME or APPDATA, which is why the environment alone is not enough there.
#[cfg(all(not(test), debug_assertions, feature = "qa-native"))]
fn qa_root() -> Option<std::path::PathBuf> {
    std::env::var_os("RIGHTKIT_VIEWRIGHT_QA_DATA_DIR").map(std::path::PathBuf::from)
}

/// The roaming data folder (the database lives under it).
pub(crate) fn data_dir() -> Option<std::path::PathBuf> {
    #[cfg(test)]
    return Some(test_root().join("data"));
    #[cfg(not(test))]
    {
        #[cfg(all(debug_assertions, feature = "qa-native"))]
        if let Some(root) = qa_root() {
            return Some(root);
        }
        dirs::data_dir()
    }
}

/// The local data folder (logs, the PDF bench artifacts, the WebView2 profile).
pub(crate) fn data_local_dir() -> Option<std::path::PathBuf> {
    #[cfg(test)]
    return Some(test_root().join("local"));
    #[cfg(not(test))]
    {
        #[cfg(all(debug_assertions, feature = "qa-native"))]
        if let Some(root) = qa_root() {
            return Some(root.join("local"));
        }
        dirs::data_local_dir()
    }
}

/// The cache folder Tauri's HTTP plugin uses.
pub(crate) fn cache_dir() -> Option<std::path::PathBuf> {
    #[cfg(test)]
    return Some(test_root().join("cache"));
    #[cfg(not(test))]
    {
        #[cfg(all(debug_assertions, feature = "qa-native"))]
        if let Some(root) = qa_root() {
            return Some(root.join("cache"));
        }
        dirs::cache_dir()
    }
}

/// The user's home folder, for the sidebar's Locations.
pub(crate) fn home_dir() -> Option<std::path::PathBuf> {
    #[cfg(test)]
    return Some(test_root().join("home"));
    #[cfg(not(test))]
    {
        #[cfg(all(debug_assertions, feature = "qa-native"))]
        if let Some(home) = std::env::var_os("RIGHTKIT_VIEWRIGHT_QA_HOME") {
            return Some(std::path::PathBuf::from(home));
        }
        dirs::home_dir()
    }
}

/// True when `home_dir` is not the user's real home (tests, or a QA run that named its own).
pub(crate) fn home_is_isolated() -> bool {
    #[cfg(test)]
    return true;
    #[cfg(not(test))]
    {
        #[cfg(all(debug_assertions, feature = "qa-native"))]
        if std::env::var_os("RIGHTKIT_VIEWRIGHT_QA_HOME").is_some() {
            return true;
        }
        false
    }
}

#[cfg(test)]
mod tests {
    /// Fails if any folder the app resolves while under test is outside the per-process temp
    /// root: a test binary must never be able to reach the user's real folders.
    #[test]
    fn folders_resolved_under_test_stay_inside_the_temp_root() {
        let root = super::test_root();
        assert!(root.starts_with(std::env::temp_dir()));
        let resolved = [
            super::data_dir(),
            super::data_local_dir(),
            super::cache_dir(),
            super::home_dir(),
            Some(crate::persistence::db_path()),
            Some(crate::logs::log_path()),
        ];
        for path in resolved {
            let path = path.expect("a folder is always resolved under test");
            assert!(
                path.starts_with(&root),
                "{} is outside the test root {}",
                path.display(),
                root.display()
            );
        }
    }
}
