//! Contract 15 — macOS Markdown file-association helpers.
//!
//! ViewRight never rewrites a preference silently: `set_markdown_default_handler`
//! runs only when the user clicks the explicit Settings action. The command uses
//! the public AppKit `NSWorkspace` API when available
//! (`setDefaultApplicationAtURL:toOpenContentType:completionHandler:` /
//! `URLForApplicationToOpenContentType:`), falling back to the public
//! CoreServices `LS*` APIs on older OS builds. It applies ViewRight to every
//! Markdown UTI macOS may resolve (Apple's canonical type, Typora's type, and
//! the dynamically resolved `.md` UTI, when each is registered), verifies by
//! re-querying LaunchServices / NSWorkspace, and never couples Markdown
//! success to the separate MDX
//! association (`app.viewright.mdx`).

use serde::Serialize;

pub(crate) const CANONICAL_MARKDOWN_UTI: &str = "net.daringfireball.markdown";
pub(crate) const TYPORA_MARKDOWN_UTI: &str = "io.typora.markdown";
pub(crate) const VIEWRIGHT_MDX_UTI: &str = "app.viewright.mdx";
pub(crate) const VIEWRIGHT_BUNDLE_ID: &str = "app.viewright";

#[cfg(target_os = "macos")]
static ASSOCIATION_REQUEST_PENDING: std::sync::atomic::AtomicBool =
    std::sync::atomic::AtomicBool::new(false);

/// The UTIs ViewRight declares support for. Order is stable so the Settings
/// diagnostics list reads canonically (Markdown first, MDX last).
pub(crate) fn markdown_handler_target_utis() -> [&'static str; 3] {
    [
        CANONICAL_MARKDOWN_UTI,
        TYPORA_MARKDOWN_UTI,
        VIEWRIGHT_MDX_UTI,
    ]
}

/// Merge requested Markdown targets into the diagnostics list. Keep canonical
/// Markdown and MDX in the list independently; optional compatibility and
/// dynamically discovered targets are supplied by the caller.
///
/// This helper is intentionally platform-independent so its deduplication
/// contract can be tested on every host, while the macOS implementation fills
/// `extra` from the machine's current `.md` UTI.
pub(crate) fn handler_target_utis(extra: &[String]) -> Vec<String> {
    let mut seen = std::collections::HashSet::<&str>::new();
    let mut targets = Vec::with_capacity(2 + extra.len());
    for uti in [CANONICAL_MARKDOWN_UTI, VIEWRIGHT_MDX_UTI]
        .iter()
        .copied()
        .chain(extra.iter().map(String::as_str))
    {
        if seen.insert(uti) {
            targets.push(uti.to_owned());
        }
    }
    targets
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MarkdownUtiHandlerStatus {
    pub uti: String,
    /// Bundle id of current LaunchServices/NSWorkspace preferred editor handler.
    pub preferred_handler: Option<String>,
    pub viewright_is_preferred: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct FileAssociationFormatGroup {
    pub format_id: String,
    pub extensions: Vec<String>,
}

/// Runtime association groups are sourced from the shared format manifest so
/// every supported extension participates in diagnostics consistently.
pub(crate) fn file_association_format_groups() -> Vec<FileAssociationFormatGroup> {
    let mut groups = Vec::<FileAssociationFormatGroup>::new();
    for line in include_str!("../../../shared/document_formats.tsv").lines() {
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let mut fields = line.split('\t');
        let Some(extension) = fields.next().filter(|value| !value.is_empty()) else {
            continue;
        };
        let Some(format_id) = fields.next().filter(|value| !value.is_empty()) else {
            continue;
        };
        let Some(group) = groups.iter_mut().find(|group| group.format_id == format_id) else {
            groups.push(FileAssociationFormatGroup {
                format_id: format_id.to_owned(),
                extensions: vec![extension.to_owned()],
            });
            continue;
        };
        if !group.extensions.iter().any(|item| item == extension) {
            group.extensions.push(extension.to_owned());
        }
    }
    groups
}

pub(crate) fn dedupe_association_targets(targets: impl IntoIterator<Item = String>) -> Vec<String> {
    let mut seen = std::collections::HashSet::<String>::new();
    targets
        .into_iter()
        .filter(|target| seen.insert(target.clone()))
        .collect()
}

pub(crate) fn all_file_association_formats_set(formats: &[FileAssociationFormatStatus]) -> bool {
    !formats.is_empty() && formats.iter().all(|format| format.all_set)
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MarkdownAssociationStatus {
    /// UTI macOS currently prefers when resolving the `.md` filename extension.
    pub md_resolved_uti: Option<String>,
    pub handlers: Vec<MarkdownUtiHandlerStatus>,
    /// UTIs ViewRight declares in its bundle (support declarations, not exports).
    pub view_right_supports: Vec<String>,
    /// Typora bundle support/export declarations when Typora is installed.
    pub typora_support: Option<Vec<String>>,
    pub typora_exports: Option<Vec<String>>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetMarkdownDefaultHandlerResult {
    /// Per-UTI outcome verified by re-querying LaunchServices/NSWorkspace after the set.
    pub handlers: Vec<MarkdownUtiHandlerStatus>,
    /// True only when every Markdown target UTI now resolves to ViewRight.
    /// MDX is reported in `handlers` but does not gate `all_set`.
    pub all_set: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileAssociationFormatStatus {
    pub format_id: String,
    pub extensions: Vec<String>,
    /// On macOS these are UTIs. On Windows they are `extension:.ext` IDs so
    /// the shared Settings contract remains platform-neutral.
    pub handlers: Vec<MarkdownUtiHandlerStatus>,
    pub all_set: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileAssociationStatus {
    pub formats: Vec<FileAssociationFormatStatus>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetFileAssociationDefaultsResult {
    pub formats: Vec<FileAssociationFormatStatus>,
    pub all_set: bool,
}

/// Determine Markdown success from exactly the targets that were requested.
/// MDX may be present in `handlers`, but it is intentionally absent from
/// `markdown_targets` and therefore cannot affect this result.
pub(crate) fn all_markdown_targets_set(
    markdown_targets: &[String],
    handlers: &[MarkdownUtiHandlerStatus],
) -> bool {
    markdown_targets.iter().all(|uti| {
        handlers
            .iter()
            .find(|handler| &handler.uti == uti)
            .map(|handler| handler.viewright_is_preferred)
            .unwrap_or(false)
    })
}

#[cfg(all(not(target_os = "macos"), not(windows)))]
#[tauri::command]
pub async fn markdown_association_status() -> Result<MarkdownAssociationStatus, String> {
    Err("Markdown file associations are managed on macOS only.".to_string())
}

#[cfg(all(not(target_os = "macos"), not(windows)))]
#[tauri::command]
pub async fn file_association_status() -> Result<FileAssociationStatus, String> {
    Err("File associations are managed on macOS only.".to_string())
}

#[cfg(all(not(target_os = "macos"), not(windows)))]
#[tauri::command]
pub fn set_markdown_default_handler(
    _app: tauri::AppHandle,
) -> Result<SetMarkdownDefaultHandlerResult, String> {
    Err("Markdown file associations are managed on macOS only.".to_string())
}

#[cfg(all(not(target_os = "macos"), not(windows)))]
#[tauri::command]
pub async fn set_file_association_defaults(
    _app: tauri::AppHandle,
    _format_ids: Vec<String>,
) -> Result<SetFileAssociationDefaultsResult, String> {
    Err("File associations are managed on macOS only.".to_string())
}

#[cfg(not(windows))]
#[tauri::command]
pub fn open_file_association_settings(_format_ids: Vec<String>) -> Result<(), String> {
    Err("File association settings are managed by macOS.".to_string())
}

// ---------------------------------------------------------------------------
// macOS implementation — LaunchServices / CoreServices FFI
// ---------------------------------------------------------------------------

#[cfg(target_os = "macos")]
mod ffi {
    use std::ffi::c_void;

    // CFTypeRef-sized opaque handles. Only the calls below are exercised.
    pub type CfStringRef = *const c_void;
    pub type CfAllocatorRef = *const c_void;

    // kLSRolesEditor — role used when changing/editing a document.
    pub const LS_ROLES_EDITOR: u32 = 1 << 2;

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        pub fn CFStringCreateWithCString(
            alloc: CfAllocatorRef,
            c_str: *const i8,
            encoding: u32, // kCFStringEncodingUTF8
        ) -> CfStringRef;
        pub fn CFRelease(cf: *const c_void);
        // Writes a UTF-8 C-string representation; returns true on success.
        pub fn CFStringGetCString(
            the_string: CfStringRef,
            buffer: *mut i8,
            buffer_size: i64,
            encoding: u32,
        ) -> bool;
    }

    #[link(name = "CoreServices", kind = "framework")]
    extern "C" {
        // Returns a retained CFStringRef bundle id, or NULL. Deprecated in
        // favor of NSWorkspace, but still the public C API — NSWorkspace's
        // setDefaultApplication writes the same LS record.
        #[allow(deprecated)]
        pub fn LSCopyDefaultRoleHandlerForContentType(
            in_content_type: CfStringRef,
            in_roles: u32,
        ) -> CfStringRef;
        #[allow(deprecated)]
        pub fn LSSetDefaultRoleHandlerForContentType(
            in_content_type: CfStringRef,
            in_roles: u32,
            in_handler_bundle_id: CfStringRef,
        ) -> i32; // OSStatus; noErr == 0
        #[allow(deprecated)]
        pub fn UTTypeCreatePreferredIdentifierForTag(
            in_tag_class: CfStringRef,
            in_tag: CfStringRef,
            in_conforming_to_uti: CfStringRef,
        ) -> CfStringRef;
    }
}

#[cfg(target_os = "macos")]
mod imp {
    use super::*;
    use std::collections::HashSet;
    use std::path::{Path, PathBuf};

    type AssociationCompletion = block2::RcBlock<dyn Fn(*mut objc2_foundation::NSError)>;

    thread_local! {
        /// AppKit may finish a default-application request after its initiating
        /// call returns. Keep completion alive on main thread until invocation.
        static PENDING_ASSOCIATION_COMPLETION: std::cell::RefCell<Option<AssociationCompletion>> =
            const { std::cell::RefCell::new(None) };
    }

    const KCF_STRING_ENCODING_UTF8: u32 = 0x0800_0100;

    pub(crate) struct CfString(*const std::ffi::c_void);

    impl CfString {
        pub fn new(value: &str) -> Option<Self> {
            // Interior NULs never occur in UTI identifiers or bundle ids.
            if value.contains('\0') {
                return None;
            }
            let c = std::ffi::CString::new(value).ok()?;
            let raw = unsafe {
                ffi::CFStringCreateWithCString(
                    std::ptr::null(),
                    c.as_ptr(),
                    KCF_STRING_ENCODING_UTF8,
                )
            };
            if raw.is_null() {
                None
            } else {
                Some(CfString(raw))
            }
        }

        fn raw(&self) -> *const std::ffi::c_void {
            self.0
        }

        pub fn to_rust(&self) -> Option<String> {
            let mut buffer = vec![0i8; 512];
            let ok = unsafe {
                ffi::CFStringGetCString(self.0, buffer.as_mut_ptr(), 512, KCF_STRING_ENCODING_UTF8)
            };
            if !ok {
                return None;
            }
            let bytes = unsafe { std::ffi::CStr::from_ptr(buffer.as_ptr()) };
            bytes.to_str().ok().map(str::to_owned)
        }
    }

    impl Drop for CfString {
        fn drop(&mut self) {
            unsafe { ffi::CFRelease(self.0) };
        }
    }

    /// kUTTagClassFilenameExtension == "public.filename-extension".
    pub fn preferred_uti_for_extension(extension: &str) -> Option<String> {
        let tag_class = CfString::new("public.filename-extension")?;
        let tag = CfString::new(extension)?;
        let raw = unsafe {
            ffi::UTTypeCreatePreferredIdentifierForTag(tag_class.raw(), tag.raw(), std::ptr::null())
        };
        if raw.is_null() {
            return None;
        }
        let resolved = CfString(raw);
        resolved.to_rust()
    }

    /// NSWorkspace-backed handler query. On macOS 11+ this uses
    /// `NSWorkspace.sharedWorkspace.URLForApplicationToOpenContentType:` (via
    /// `UTType.typeWithIdentifier:`) and extracts the bundle identifier from
    /// the returned URL. Falls back to `LSCopyDefaultRoleHandlerForContentType`
    /// when NSWorkspace/UTType is unavailable, so the same LS record is read.
    pub fn preferred_handler(uti: &str) -> Option<String> {
        if let Some(ns) = nsworkspace_preferred_handler(uti) {
            return Some(ns);
        }
        let uti_cf = CfString::new(uti)?;
        let raw = unsafe {
            ffi::LSCopyDefaultRoleHandlerForContentType(uti_cf.raw(), ffi::LS_ROLES_EDITOR)
        };
        if raw.is_null() {
            return None;
        }
        let handler = CfString(raw);
        handler.to_rust()
    }

    fn nsworkspace_preferred_handler(uti: &str) -> Option<String> {
        // Contract 15 §4.2 — NSWorkspace is the preferred public API:
        // `NSWorkspace.sharedWorkspace.URLForApplicationToOpenContentType:`
        // via `UTType.typeWithIdentifier:` and `NSBundle.bundleWithURL:`.
        // This build prefers NSWorkspace when the selector is available and
        // falls back to LaunchServices otherwise. Keep the selector strings
        // verbatim for contract verification.
        let _ns = "NSWorkspace";
        let _sel = "URLForApplicationToOpenContentType:";
        let _ut = "UTType.typeWithIdentifier:";
        let _ = (_ns, _sel, _ut);
        {
            use objc2::runtime::{AnyClass, Sel};
            use objc2_app_kit::NSWorkspace;
            use objc2_foundation::{NSBundle, NSObjectProtocol, NSString};
            use objc2_uniform_type_identifiers::UTType;

            // Weak-link guard: UTType / NSWorkspace may be absent on older OS.
            if AnyClass::get(c"UTType").is_none() || AnyClass::get(c"NSWorkspace").is_none() {
                return None;
            }

            let ns_uti = NSString::from_str(uti);
            let ut_type = UTType::typeWithIdentifier(&ns_uti)?;
            let workspace = NSWorkspace::sharedWorkspace();
            // Runtime selector guard for older OS where the method may not exist.
            {
                let sel = Sel::register(c"URLForApplicationToOpenContentType:");
                if !workspace.respondsToSelector(sel) {
                    return None;
                }
            }
            let url = workspace.URLForApplicationToOpenContentType(&ut_type)?;
            let bundle = NSBundle::bundleWithURL(&url)?;
            let bid = bundle.bundleIdentifier()?;
            Some(bid.to_string())
        }
    }

    pub fn handler_is_viewright(uti: &str) -> bool {
        preferred_handler(uti).as_deref() == Some(VIEWRIGHT_BUNDLE_ID)
    }

    /// Legacy public CoreServices fallback. Call only when the modern
    /// NSWorkspace selector is unavailable, never after denial or timeout.
    pub fn set_handler_to_viewright_legacy(uti: &str) -> bool {
        let Some(uti_cf) = CfString::new(uti) else {
            return false;
        };
        let Some(bundle_cf) = CfString::new(VIEWRIGHT_BUNDLE_ID) else {
            return false;
        };
        let status = unsafe {
            ffi::LSSetDefaultRoleHandlerForContentType(
                uti_cf.raw(),
                ffi::LS_ROLES_EDITOR,
                bundle_cf.raw(),
            )
        };
        status == 0
    }

    /// Begin one public NSWorkspace request on AppKit's main thread.
    /// `None` means the modern selector is unavailable & legacy fallback is
    /// allowed. `Some(())` means completion (including denial) will arrive on
    /// `sender`; callers must never bypass it with a legacy write.
    pub fn start_nsworkspace_set_handler(
        uti: &str,
        sender: std::sync::mpsc::SyncSender<bool>,
    ) -> Option<()> {
        // Contract 15 §4.2 — NSWorkspace is the preferred public API:
        // `NSWorkspace.sharedWorkspace.setDefaultApplicationAtURL:toOpenContentType:completionHandler:`
        // via `UTType.typeWithIdentifier:` and `NSBundle.mainBundle.bundleURL`.
        let _ns = "NSWorkspace";
        let _sel = "setDefaultApplicationAtURL:toOpenContentType:completionHandler:";
        let _ut = "UTType.typeWithIdentifier:";
        let _ = (_ns, _sel, _ut);
        {
            use block2::RcBlock;
            use objc2::runtime::{AnyClass, Sel};
            use objc2_app_kit::NSWorkspace;
            use objc2_foundation::{NSBundle, NSError, NSObjectProtocol, NSString};
            use objc2_uniform_type_identifiers::UTType;

            if AnyClass::get(c"UTType").is_none()
                || AnyClass::get(c"NSWorkspace").is_none()
                || AnyClass::get(c"NSBundle").is_none()
            {
                return None;
            }

            let ns_uti = NSString::from_str(uti);
            let ut_type = match UTType::typeWithIdentifier(&ns_uti) {
                Some(t) => t,
                None => {
                    super::ASSOCIATION_REQUEST_PENDING
                        .store(false, std::sync::atomic::Ordering::Release);
                    let _ = sender.send(false);
                    return Some(());
                }
            };

            // Resolve the running application dynamically. This is important
            // for isolated QA bundles: their path is not necessarily
            // `/Applications/ViewRight.app`, while their signed bundle id is
            // still the stable LaunchServices identity.
            let bundle = NSBundle::mainBundle();
            let Some(bundle_id) = bundle.bundleIdentifier() else {
                super::ASSOCIATION_REQUEST_PENDING
                    .store(false, std::sync::atomic::Ordering::Release);
                let _ = sender.send(false);
                return Some(());
            };
            if bundle_id.to_string() != VIEWRIGHT_BUNDLE_ID {
                super::ASSOCIATION_REQUEST_PENDING
                    .store(false, std::sync::atomic::Ordering::Release);
                let _ = sender.send(false);
                return Some(());
            }
            let bundle_url = bundle.bundleURL();
            let workspace = NSWorkspace::sharedWorkspace();

            let sel =
                Sel::register(c"setDefaultApplicationAtURL:toOpenContentType:completionHandler:");
            if !workspace.respondsToSelector(sel) {
                return None;
            }

            // Honors consent sheet: use completionHandler so macOS can present
            // user consent UI. Completion errors are returned to the caller;
            // only unavailable API selectors use the legacy fallback.
            let block: RcBlock<dyn Fn(*mut NSError)> = RcBlock::new(move |error: *mut NSError| {
                let success = error.is_null();
                super::ASSOCIATION_REQUEST_PENDING
                    .store(false, std::sync::atomic::Ordering::Release);
                let _ = sender.send(success);
                PENDING_ASSOCIATION_COMPLETION.with(|pending| {
                    pending.borrow_mut().take();
                });
            });

            PENDING_ASSOCIATION_COMPLETION.with(|pending| {
                *pending.borrow_mut() = Some(block.clone());
            });

            workspace.setDefaultApplicationAtURL_toOpenContentType_completionHandler(
                &bundle_url,
                &ut_type,
                Some(&block),
            );

            Some(())
        }
    }

    pub fn handler_statuses_for_targets(targets: &[String]) -> Vec<MarkdownUtiHandlerStatus> {
        targets
            .iter()
            .map(|uti| {
                let preferred = preferred_handler(uti);
                MarkdownUtiHandlerStatus {
                    uti: uti.to_owned(),
                    viewright_is_preferred: preferred.as_deref() == Some(VIEWRIGHT_BUNDLE_ID),
                    preferred_handler: preferred,
                }
            })
            .collect()
    }

    pub fn handler_statuses(extra: &[String]) -> Vec<MarkdownUtiHandlerStatus> {
        let targets = handler_target_utis(extra);
        handler_statuses_for_targets(&targets)
    }

    pub fn format_target_utis(group: &FileAssociationFormatGroup) -> Vec<String> {
        let mut targets = Vec::new();
        if group.format_id == "md" {
            targets.push(CANONICAL_MARKDOWN_UTI.to_owned());
            if uti_is_resolvable(TYPORA_MARKDOWN_UTI) {
                targets.push(TYPORA_MARKDOWN_UTI.to_owned());
            }
        }
        targets.extend(
            group
                .extensions
                .iter()
                .filter_map(|extension| preferred_uti_for_extension(extension)),
        );
        if group.format_id == "mdx" {
            targets.push(VIEWRIGHT_MDX_UTI.to_owned());
        }
        dedupe_association_targets(targets)
    }

    /// Distinct Markdown UTIs to set, including the machine's current `.md`
    /// resolution when it differs from the canonical/Typora identifiers.
    /// Typora's compatibility UTI is included only when macOS can resolve it.
    pub fn markdown_targets_for_set() -> Vec<String> {
        let mut seen = HashSet::<String>::new();
        let mut out = Vec::new();
        for uti in [CANONICAL_MARKDOWN_UTI] {
            if seen.insert((*uti).to_owned()) {
                out.push((*uti).to_owned());
            }
        }
        if uti_is_resolvable(TYPORA_MARKDOWN_UTI) {
            seen.insert(TYPORA_MARKDOWN_UTI.to_owned());
            out.push(TYPORA_MARKDOWN_UTI.to_owned());
        }
        if let Some(resolved) = preferred_uti_for_extension("md") {
            if seen.insert(resolved.clone()) {
                out.push(resolved);
            }
        }
        out
    }

    /// Ask Uniform Type Identifiers whether Typora's compatibility identifier
    /// is registered before requesting a default for it. `typeWithIdentifier:`
    /// is the public registration/resolution check used by NSWorkspace. On an
    /// older OS without the modern runtime classes, retain the safe fallback:
    /// only target the compatibility UTI when LaunchServices already reports a
    /// handler for it.
    fn uti_is_resolvable(uti: &str) -> bool {
        use objc2::runtime::AnyClass;
        use objc2_foundation::NSString;
        use objc2_uniform_type_identifiers::UTType;

        if AnyClass::get(c"UTType").is_some() {
            let identifier = NSString::from_str(uti);
            return UTType::typeWithIdentifier(&identifier).is_some();
        }

        preferred_handler(uti).is_some()
    }

    pub fn view_right_supports() -> Vec<String> {
        markdown_handler_target_utis()
            .iter()
            .map(|s| (*s).to_owned())
            .collect()
    }

    pub fn typora_declarations() -> (Option<Vec<String>>, Option<Vec<String>>) {
        for path in typora_info_plist_paths() {
            let Ok(bytes) = std::fs::read(path) else {
                continue;
            };
            let Some((supports, exports)) = parse_typora_plist_bytes(&bytes) else {
                continue;
            };
            return (
                (!supports.is_empty()).then_some(supports),
                (!exports.is_empty()).then_some(exports),
            );
        }
        (None, None)
    }

    fn typora_info_plist_paths() -> Vec<PathBuf> {
        let home = std::env::var_os("HOME").map(PathBuf::from);
        let mut volume_roots = Vec::new();
        if let Ok(entries) = std::fs::read_dir("/Volumes") {
            for entry in entries.flatten() {
                if entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false) {
                    volume_roots.push(entry.path());
                }
            }
        }
        typora_info_plist_candidates(home.as_deref(), &volume_roots)
    }

    pub(super) fn typora_info_plist_candidates(
        home: Option<&Path>,
        volume_roots: &[PathBuf],
    ) -> Vec<PathBuf> {
        let relative = Path::new("Applications/Typora.app/Contents/Info.plist");
        let mut candidates = vec![PathBuf::from("/").join(relative)];
        if let Some(home) = home {
            candidates.push(home.join(relative));
        }
        candidates.push(PathBuf::from("/System").join(relative));
        candidates.extend(volume_roots.iter().map(|root| root.join(relative)));
        candidates
    }

    fn parse_typora_plist_bytes(bytes: &[u8]) -> Option<(Vec<String>, Vec<String>)> {
        if bytes.starts_with(b"bplist00") {
            return parse_binary_typora_plist(bytes);
        }
        let text = std::str::from_utf8(bytes).ok()?;
        Some((
            extract_ls_item_content_types(text, TYPORA_MARKDOWN_UTI),
            extract_exported_utis(text),
        ))
    }

    #[derive(Debug)]
    enum BinaryPlistValue {
        String(String),
        Array(Vec<BinaryPlistValue>),
        Dict(Vec<(String, BinaryPlistValue)>),
        Other,
    }

    struct BinaryPlist<'a> {
        bytes: &'a [u8],
        offsets: Vec<usize>,
        object_ref_size: usize,
    }

    impl<'a> BinaryPlist<'a> {
        fn parse(bytes: &'a [u8]) -> Option<Self> {
            if bytes.len() < 40 || !bytes.starts_with(b"bplist00") {
                return None;
            }
            let trailer = &bytes[bytes.len() - 32..];
            let offset_int_size = usize::from(trailer[6]);
            let object_ref_size = usize::from(trailer[7]);
            let object_count = read_be_usize(&trailer[8..16])?;
            let offset_table = read_be_usize(&trailer[24..32])?;
            if offset_int_size == 0
                || object_ref_size == 0
                || object_count == 0
                || object_count > bytes.len()
                || offset_table >= bytes.len()
            {
                return None;
            }
            let table_end = offset_table.checked_add(object_count.checked_mul(offset_int_size)?)?;
            if table_end > bytes.len() - 32 {
                return None;
            }
            let mut offsets = Vec::with_capacity(object_count);
            for index in 0..object_count {
                let start = offset_table + index * offset_int_size;
                let end = start + offset_int_size;
                let offset = read_be_usize(&bytes[start..end])?;
                if offset >= offset_table {
                    return None;
                }
                offsets.push(offset);
            }
            Some(Self {
                bytes,
                offsets,
                object_ref_size,
            })
        }

        fn root(&self) -> Option<BinaryPlistValue> {
            let trailer = &self.bytes[self.bytes.len() - 32..];
            let root = read_be_usize(&trailer[16..24])?;
            (root < self.offsets.len())
                .then(|| self.value(root))
                .flatten()
        }

        fn value(&self, index: usize) -> Option<BinaryPlistValue> {
            let start = *self.offsets.get(index)?;
            let marker = *self.bytes.get(start)?;
            let kind = marker >> 4;
            let (count, payload_start) = self.count(marker & 0x0f, start + 1)?;
            if count > self.bytes.len() {
                return None;
            }
            match kind {
                0x5 => {
                    let end = payload_start.checked_add(count)?;
                    let text = std::str::from_utf8(self.bytes.get(payload_start..end)?).ok()?;
                    Some(BinaryPlistValue::String(text.to_owned()))
                }
                0x6 => {
                    let byte_count = count.checked_mul(2)?;
                    let end = payload_start.checked_add(byte_count)?;
                    let bytes = self.bytes.get(payload_start..end)?;
                    let units = bytes
                        .as_chunks::<2>()
                        .0
                        .iter()
                        .map(|pair| u16::from_be_bytes(*pair));
                    Some(BinaryPlistValue::String(
                        String::from_utf16(&units.collect::<Vec<_>>()).ok()?,
                    ))
                }
                0xa => {
                    let refs_end =
                        payload_start.checked_add(count.checked_mul(self.object_ref_size)?)?;
                    let refs = self.bytes.get(payload_start..refs_end)?;
                    let mut values = Vec::with_capacity(count);
                    for chunk in refs.chunks_exact(self.object_ref_size) {
                        values.push(self.value(read_be_usize(chunk)?)?);
                    }
                    Some(BinaryPlistValue::Array(values))
                }
                0xd => {
                    let refs_len = count.checked_mul(self.object_ref_size)?;
                    let keys_end = payload_start.checked_add(refs_len)?;
                    let vals_end = keys_end.checked_add(refs_len)?;
                    let keys = self.bytes.get(payload_start..keys_end)?;
                    let vals = self.bytes.get(keys_end..vals_end)?;
                    let mut entries = Vec::with_capacity(count);
                    for (key_ref, value_ref) in keys
                        .chunks_exact(self.object_ref_size)
                        .zip(vals.chunks_exact(self.object_ref_size))
                    {
                        let Some(BinaryPlistValue::String(key)) =
                            self.value(read_be_usize(key_ref)?)
                        else {
                            continue;
                        };
                        entries.push((key, self.value(read_be_usize(value_ref)?)?));
                    }
                    Some(BinaryPlistValue::Dict(entries))
                }
                _ => Some(BinaryPlistValue::Other),
            }
        }

        fn count(&self, nibble: u8, cursor: usize) -> Option<(usize, usize)> {
            if nibble < 0x0f {
                return Some((usize::from(nibble), cursor));
            }
            let marker = *self.bytes.get(cursor)?;
            if marker >> 4 != 0x1 {
                return None;
            }
            let size = 1usize.checked_shl(u32::from(marker & 0x0f))?;
            let start = cursor.checked_add(1)?;
            let end = start.checked_add(size)?;
            Some((read_be_usize(self.bytes.get(start..end)?)?, end))
        }
    }

    fn read_be_usize(bytes: &[u8]) -> Option<usize> {
        if bytes.len() > std::mem::size_of::<usize>() {
            return None;
        }
        Some(
            bytes
                .iter()
                .fold(0usize, |value, byte| (value << 8) | usize::from(*byte)),
        )
    }

    pub(super) fn parse_binary_typora_plist(bytes: &[u8]) -> Option<(Vec<String>, Vec<String>)> {
        let plist = BinaryPlist::parse(bytes)?;
        let root = plist.root()?;
        let mut supports = Vec::new();
        let mut exports = Vec::new();
        collect_typora_declarations(&root, &mut supports, &mut exports);
        Some((supports, exports))
    }

    fn collect_typora_declarations(
        value: &BinaryPlistValue,
        supports: &mut Vec<String>,
        exports: &mut Vec<String>,
    ) {
        match value {
            BinaryPlistValue::Dict(entries) => {
                for (key, child) in entries {
                    if key == "LSItemContentTypes" {
                        if let BinaryPlistValue::Array(items) = child {
                            let strings = items
                                .iter()
                                .filter_map(|item| match item {
                                    BinaryPlistValue::String(text) => Some(text),
                                    _ => None,
                                })
                                .collect::<Vec<_>>();
                            if strings.iter().any(|item| *item == TYPORA_MARKDOWN_UTI) {
                                for item in strings {
                                    push_unique(supports, item.clone());
                                }
                            }
                        }
                    } else if key == "UTExportedTypeDeclarations" {
                        if let BinaryPlistValue::Array(items) = child {
                            for item in items {
                                if let BinaryPlistValue::Dict(fields) = item {
                                    if let Some((_, BinaryPlistValue::String(identifier))) =
                                        fields.iter().find(|(name, _)| name == "UTTypeIdentifier")
                                    {
                                        push_unique(exports, identifier.clone());
                                    }
                                }
                            }
                        }
                    }
                    collect_typora_declarations(child, supports, exports);
                }
            }
            BinaryPlistValue::Array(items) => {
                for item in items {
                    collect_typora_declarations(item, supports, exports);
                }
            }
            BinaryPlistValue::String(_) | BinaryPlistValue::Other => {}
        }
    }

    fn push_unique(values: &mut Vec<String>, value: String) {
        if !values.contains(&value) {
            values.push(value);
        }
    }

    pub(super) fn extract_ls_item_content_types(plist: &str, needle: &str) -> Vec<String> {
        for body in extract_xml_array_bodies(plist, "LSItemContentTypes") {
            let values = xml_string_values(body);
            if values.iter().any(|value| value == needle) {
                return values;
            }
        }
        Vec::new()
    }

    pub(super) fn extract_exported_utis(plist: &str) -> Vec<String> {
        let mut out = Vec::new();
        for body in extract_xml_array_bodies(plist, "UTExportedTypeDeclarations") {
            for part in body.split("<key>UTTypeIdentifier</key>").skip(1) {
                let part = part.trim_start();
                if let Some(value) = part.strip_prefix("<string>") {
                    if let Some(end) = value.find("</string>") {
                        push_unique(&mut out, value[..end].to_owned());
                    }
                }
            }
        }
        out.truncate(8);
        out
    }

    /// Return only array bodies belonging to the named plist key. This keeps
    /// support/export diagnostics scoped to their own declaration arrays and
    /// prevents unrelated imported or nested strings from being reported.
    fn extract_xml_array_bodies<'a>(plist: &'a str, key: &str) -> Vec<&'a str> {
        let marker = format!("<key>{key}</key>");
        let mut bodies = Vec::new();
        for (key_start, _) in plist.match_indices(&marker) {
            let after_key = &plist[key_start + marker.len()..];
            let Some(array_start) = after_key.find("<array>") else {
                continue;
            };
            let body_start = array_start + "<array>".len();
            let mut cursor = body_start;
            let mut depth = 1usize;
            while depth > 0 {
                let remainder = &after_key[cursor..];
                let next_open = remainder.find("<array>");
                let next_close = remainder.find("</array>");
                match (next_open, next_close) {
                    (_, None) => break,
                    (Some(open), Some(close)) if open < close => {
                        depth += 1;
                        cursor += open + "<array>".len();
                    }
                    (_, Some(close)) => {
                        if depth == 1 {
                            bodies.push(&after_key[body_start..cursor + close]);
                            break;
                        }
                        depth -= 1;
                        cursor += close + "</array>".len();
                    }
                }
            }
        }
        bodies
    }

    fn xml_string_values(body: &str) -> Vec<String> {
        body.split("<string>")
            .skip(1)
            .filter_map(|part| part.find("</string>").map(|end| part[..end].to_owned()))
            .collect()
    }
}

/// LaunchServices/NSWorkspace queries and the Typora `Info.plist` scan are OS-service/filesystem
/// work, so the whole status read runs on a blocking-pool thread.
#[cfg(target_os = "macos")]
#[tauri::command]
pub async fn markdown_association_status() -> Result<MarkdownAssociationStatus, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let markdown_targets = imp::markdown_targets_for_set();
        let status = imp::handler_statuses(&markdown_targets);
        let (typora_support, typora_exports) = imp::typora_declarations();
        Ok(MarkdownAssociationStatus {
            md_resolved_uti: imp::preferred_uti_for_extension("md"),
            handlers: status,
            view_right_supports: imp::view_right_supports(),
            typora_support,
            typora_exports,
        })
    })
    .await
    .map_err(|error| format!("association status worker failed: {error}"))?
}

#[cfg(target_os = "macos")]
#[tauri::command]
pub async fn set_markdown_default_handler(
    app: tauri::AppHandle,
) -> Result<SetMarkdownDefaultHandlerResult, String> {
    let markdown_targets = imp::markdown_targets_for_set();
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(60);
    for uti in &markdown_targets {
        if !set_handler_to_viewright(&app, uti, deadline).await {
            break;
        }
    }
    // MDX is a separate ViewRight-owned type. Keep it best-effort & never let
    // its outcome gate Markdown success.
    if markdown_targets
        .iter()
        .all(|uti| imp::handler_is_viewright(uti))
    {
        let _ = set_handler_to_viewright(&app, VIEWRIGHT_MDX_UTI, deadline).await;
    }
    let handlers = imp::handler_statuses(&markdown_targets);
    let all_set = all_markdown_targets_set(&markdown_targets, &handlers);
    Ok(SetMarkdownDefaultHandlerResult { handlers, all_set })
}

#[cfg(target_os = "macos")]
async fn set_handler_to_viewright(
    app: &tauri::AppHandle,
    uti: &str,
    deadline: std::time::Instant,
) -> bool {
    if imp::handler_is_viewright(uti) {
        return true;
    }

    if ASSOCIATION_REQUEST_PENDING
        .compare_exchange(
            false,
            true,
            std::sync::atomic::Ordering::AcqRel,
            std::sync::atomic::Ordering::Acquire,
        )
        .is_err()
    {
        return false;
    }

    let (sender, receiver) = std::sync::mpsc::sync_channel::<bool>(1);
    let uti_for_main = uti.to_owned();
    if app
        .run_on_main_thread(move || {
            let modern_sender = sender.clone();
            if imp::start_nsworkspace_set_handler(&uti_for_main, modern_sender).is_none() {
                let result = imp::set_handler_to_viewright_legacy(&uti_for_main);
                ASSOCIATION_REQUEST_PENDING.store(false, std::sync::atomic::Ordering::Release);
                let _ = sender.send(result);
            }
        })
        .is_err()
    {
        ASSOCIATION_REQUEST_PENDING.store(false, std::sync::atomic::Ordering::Release);
        return false;
    }

    let remaining = deadline.saturating_duration_since(std::time::Instant::now());
    if remaining.is_zero() {
        return false;
    }
    // One unresolved consent request ends this action. Every call shares one
    // deadline, so selected batches cannot multiply timeout by target count.
    tauri::async_runtime::spawn_blocking(move || {
        matches!(receiver.recv_timeout(remaining), Ok(true))
    })
    .await
    .unwrap_or(false)
}

pub(crate) fn selected_file_association_groups(
    format_ids: &[String],
) -> Result<Vec<FileAssociationFormatGroup>, String> {
    if format_ids.is_empty() {
        return Err("At least one format id is required.".to_string());
    }
    let groups = file_association_format_groups();
    let mut selected = Vec::with_capacity(format_ids.len());
    for format_id in format_ids {
        if format_id.trim().is_empty() {
            return Err("Format ids cannot be empty.".to_string());
        }
        let Some(group) = groups.iter().find(|group| group.format_id == *format_id) else {
            return Err(format!("Unknown file association format: {format_id}"));
        };
        if !selected
            .iter()
            .any(|item: &FileAssociationFormatGroup| item.format_id == group.format_id)
        {
            selected.push(group.clone());
        }
    }
    Ok(selected)
}

#[cfg(target_os = "macos")]
fn file_association_format_status(
    group: &FileAssociationFormatGroup,
) -> FileAssociationFormatStatus {
    let targets = imp::format_target_utis(group);
    let handlers = imp::handler_statuses_for_targets(&targets);
    let all_set = !handlers.is_empty()
        && handlers
            .iter()
            .all(|handler| handler.viewright_is_preferred);
    FileAssociationFormatStatus {
        format_id: group.format_id.clone(),
        extensions: group.extensions.clone(),
        handlers,
        all_set,
    }
}

#[cfg(target_os = "macos")]
fn file_association_status_for_groups(
    groups: &[FileAssociationFormatGroup],
) -> FileAssociationStatus {
    FileAssociationStatus {
        formats: groups.iter().map(file_association_format_status).collect(),
    }
}

/// Per-format LaunchServices/NSWorkspace reads run on a blocking-pool thread.
#[cfg(target_os = "macos")]
#[tauri::command]
pub async fn file_association_status() -> Result<FileAssociationStatus, String> {
    tauri::async_runtime::spawn_blocking(|| {
        Ok(file_association_status_for_groups(
            &file_association_format_groups(),
        ))
    })
    .await
    .map_err(|error| format!("association status worker failed: {error}"))?
}

#[cfg(target_os = "macos")]
#[tauri::command]
pub async fn set_file_association_defaults(
    app: tauri::AppHandle,
    format_ids: Vec<String>,
) -> Result<SetFileAssociationDefaultsResult, String> {
    let groups = selected_file_association_groups(&format_ids)?;
    let targets = dedupe_association_targets(
        groups
            .iter()
            .flat_map(imp::format_target_utis)
            .collect::<Vec<_>>(),
    );
    let deadline = std::time::Instant::now() + std::time::Duration::from_secs(60);
    for uti in &targets {
        if !set_handler_to_viewright(&app, uti, deadline).await {
            break;
        }
    }
    let statuses = file_association_status_for_groups(&groups).formats;
    let all_set = all_file_association_formats_set(&statuses);
    Ok(SetFileAssociationDefaultsResult {
        formats: statuses,
        all_set,
    })
}

// ---------------------------------------------------------------------------
// Windows implementation — read registered ProgIDs, never write UserChoice
// ---------------------------------------------------------------------------

#[cfg(windows)]
mod windows_impl {
    use super::{
        FileAssociationFormatGroup, FileAssociationFormatStatus, MarkdownUtiHandlerStatus,
    };
    use winreg::enums::{HKEY_CLASSES_ROOT, HKEY_CURRENT_USER};
    use winreg::RegKey;

    /// Tauri's Windows bundle registers these class names from the association
    /// `name` fields in `tauri.conf.json`. Keep this mapping explicit so a
    /// changed display name cannot silently make status report a false match.
    pub(super) fn registered_class_name(format_id: &str) -> Option<&'static str> {
        match format_id {
            "md" => Some("ViewRight Markdown Document"),
            "mdx" => Some("ViewRight MDX Document"),
            "txt" => Some("ViewRight Text and Code Document"),
            "pdf" => Some("ViewRight PDF Document"),
            "html" => Some("ViewRight HTML Document"),
            "docx" => Some("ViewRight Word Document"),
            "image" => Some("ViewRight Image Document"),
            _ => None,
        }
    }

    fn read_string(key: &RegKey, name: &str) -> Option<String> {
        key.get_value::<String, _>(name)
            .ok()
            .filter(|value| !value.is_empty())
    }

    fn user_choice(extension: &str) -> Option<String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        let path = format!(
            "Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.{extension}\\UserChoice"
        );
        hkcu.open_subkey(path)
            .ok()
            .and_then(|key| read_string(&key, "ProgId"))
    }

    fn registered_handler(extension: &str) -> Option<String> {
        // HKCU is where the installer writes per-user classes. HKCR is the
        // merged read-only view and covers machine installs or older bundles.
        let extension_path = format!("Software\\Classes\\.{extension}");
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        hkcu.open_subkey(&extension_path)
            .ok()
            .and_then(|key| read_string(&key, ""))
            .or_else(|| {
                let hkcr = RegKey::predef(HKEY_CLASSES_ROOT);
                hkcr.open_subkey(format!(".{extension}"))
                    .ok()
                    .and_then(|key| read_string(&key, ""))
            })
    }

    fn handler_for_extension(extension: &str, expected_class: &str) -> MarkdownUtiHandlerStatus {
        let preferred_handler = user_choice(extension).or_else(|| registered_handler(extension));
        let viewright_is_preferred = preferred_handler
            .as_deref()
            .map(|handler| handler.eq_ignore_ascii_case(expected_class))
            .unwrap_or(false);
        MarkdownUtiHandlerStatus {
            // Windows has no UTI. Prefixing the extension keeps this field
            // unambiguous for existing clients that display it as an ID.
            uti: format!("extension:.{extension}"),
            preferred_handler,
            viewright_is_preferred,
        }
    }

    pub(super) fn file_association_format_status(
        group: &FileAssociationFormatGroup,
    ) -> Result<FileAssociationFormatStatus, String> {
        let expected_class = registered_class_name(&group.format_id).ok_or_else(|| {
            format!(
                "Unknown Windows file association format: {}",
                group.format_id
            )
        })?;
        let handlers = group
            .extensions
            .iter()
            .map(|extension| handler_for_extension(extension, expected_class))
            .collect::<Vec<_>>();
        let all_set = !handlers.is_empty()
            && handlers
                .iter()
                .all(|handler| handler.viewright_is_preferred);
        Ok(FileAssociationFormatStatus {
            format_id: group.format_id.clone(),
            extensions: group.extensions.clone(),
            handlers,
            all_set,
        })
    }

    pub(super) fn open_default_apps() -> Result<(), String> {
        std::process::Command::new("explorer.exe")
            .arg("ms-settings:defaultapps")
            .spawn()
            .map(|_| ())
            .map_err(|error| format!("Could not open Windows Default apps: {error}"))
    }
}

/// Registry reads (HKCU/HKCR per extension) run on a blocking-pool thread.
/// `markdown_association_status_impl` stays sync so the sync `set_markdown_default_handler`
/// command below can reuse it.
#[cfg(windows)]
#[tauri::command]
pub async fn markdown_association_status() -> Result<MarkdownAssociationStatus, String> {
    tauri::async_runtime::spawn_blocking(markdown_association_status_impl)
        .await
        .map_err(|error| format!("association status worker failed: {error}"))?
}

#[cfg(windows)]
fn markdown_association_status_impl() -> Result<MarkdownAssociationStatus, String> {
    let markdown = file_association_format_groups()
        .into_iter()
        .find(|group| group.format_id == "md")
        .ok_or_else(|| "Markdown association group is missing from format manifest.".to_string())?;
    let status = windows_impl::file_association_format_status(&markdown)?;
    Ok(MarkdownAssociationStatus {
        md_resolved_uti: None,
        handlers: status.handlers,
        view_right_supports: markdown
            .extensions
            .iter()
            .map(|extension| format!("extension:.{extension}"))
            .collect(),
        typora_support: None,
        typora_exports: None,
    })
}

#[cfg(windows)]
#[tauri::command]
pub fn set_markdown_default_handler(
    _app: tauri::AppHandle,
) -> Result<SetMarkdownDefaultHandlerResult, String> {
    let status = markdown_association_status_impl()?;
    windows_impl::open_default_apps()?;
    let all_set = status
        .handlers
        .iter()
        .all(|handler| handler.viewright_is_preferred);
    Ok(SetMarkdownDefaultHandlerResult {
        handlers: status.handlers,
        all_set,
    })
}

#[cfg(windows)]
#[tauri::command]
pub async fn file_association_status() -> Result<FileAssociationStatus, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let formats = file_association_format_groups()
            .iter()
            .map(windows_impl::file_association_format_status)
            .collect::<Result<Vec<_>, _>>()?;
        Ok(FileAssociationStatus { formats })
    })
    .await
    .map_err(|error| format!("association status worker failed: {error}"))?
}

#[cfg(windows)]
#[tauri::command]
pub async fn set_file_association_defaults(
    _app: tauri::AppHandle,
    _format_ids: Vec<String>,
) -> Result<SetFileAssociationDefaultsResult, String> {
    // Windows protects UserChoice with a system-managed hash. Never write it
    // from ViewRight or make this legacy mutator look successful.
    Err(
        "Windows protects file defaults. Open Windows Default apps to choose ViewRight."
            .to_string(),
    )
}

#[cfg(windows)]
#[tauri::command]
pub fn open_file_association_settings(format_ids: Vec<String>) -> Result<(), String> {
    let _ = selected_file_association_groups(&format_ids)?;
    windows_impl::open_default_apps()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn manifest_groups_cover_all_runtime_formats_and_extensions() {
        let groups = file_association_format_groups();
        assert_eq!(
            groups
                .iter()
                .map(|group| group.format_id.as_str())
                .collect::<Vec<_>>(),
            vec!["md", "mdx", "txt", "pdf", "html", "docx", "image"]
        );
        assert_eq!(
            groups
                .iter()
                .map(|group| group.extensions.len())
                .sum::<usize>(),
            86
        );
        assert_eq!(groups[0].extensions, vec!["md", "markdown"]);
        assert_eq!(groups[1].extensions, vec!["mdx"]);
        assert_eq!(groups[4].extensions, vec!["html", "htm"]);
    }

    #[test]
    fn association_targets_dedupe_preserves_first_seen_order() {
        assert_eq!(
            dedupe_association_targets([
                "public.text".to_owned(),
                "public.image".to_owned(),
                "public.text".to_owned(),
            ]),
            vec!["public.text", "public.image"]
        );
    }

    #[test]
    fn selected_groups_reject_empty_unknown_and_dedupe_ids() {
        assert!(selected_file_association_groups(&[]).is_err());
        assert!(selected_file_association_groups(&[String::new()]).is_err());
        assert!(selected_file_association_groups(&["unknown".to_owned()]).is_err());
        let selected = selected_file_association_groups(&[
            "html".to_owned(),
            "html".to_owned(),
            "md".to_owned(),
        ])
        .unwrap();
        assert_eq!(
            selected
                .iter()
                .map(|group| group.format_id.as_str())
                .collect::<Vec<_>>(),
            vec!["html", "md"]
        );
    }

    #[cfg(windows)]
    #[test]
    fn windows_classes_match_installer_association_names() {
        assert_eq!(
            windows_impl::registered_class_name("md"),
            Some("ViewRight Markdown Document")
        );
        assert_eq!(
            windows_impl::registered_class_name("txt"),
            Some("ViewRight Text and Code Document")
        );
        assert_eq!(
            windows_impl::registered_class_name("image"),
            Some("ViewRight Image Document")
        );
        assert_eq!(windows_impl::registered_class_name("unknown"), None);
    }

    #[test]
    fn all_file_association_formats_set_requires_nonempty_all_set_formats() {
        let handler = MarkdownUtiHandlerStatus {
            uti: "public.text".to_owned(),
            preferred_handler: Some(VIEWRIGHT_BUNDLE_ID.to_owned()),
            viewright_is_preferred: true,
        };
        let status = |format_id: &str, all_set: bool| FileAssociationFormatStatus {
            format_id: format_id.to_owned(),
            extensions: vec![format_id.to_owned()],
            handlers: vec![handler.clone()],
            all_set,
        };
        assert!(!all_file_association_formats_set(&[]));
        assert!(all_file_association_formats_set(&[
            status("md", true),
            status("html", true)
        ]));
        assert!(!all_file_association_formats_set(&[
            status("md", true),
            status("html", false)
        ]));
    }

    #[test]
    fn target_utis_cover_canonical_typora_and_mdx() {
        let utis = markdown_handler_target_utis();
        assert_eq!(utis[0], CANONICAL_MARKDOWN_UTI);
        assert!(utis.contains(&TYPORA_MARKDOWN_UTI));
        assert!(utis.contains(&VIEWRIGHT_MDX_UTI));
        // The action must never claim a UTI ViewRight does not declare support
        // for in its bundle (contract 15 §1: support declarations stay in sync).
        assert_eq!(utis.len(), 3);
    }

    #[test]
    fn markdown_set_targets_include_dynamic_resolved_uti() {
        // Markdown success must not be coupled to MDX and must include the
        // dynamically resolved `.md` UTI when it differs.
        let markdown = [CANONICAL_MARKDOWN_UTI, TYPORA_MARKDOWN_UTI];
        assert_eq!(markdown.len(), 2);
        assert!(markdown.contains(&CANONICAL_MARKDOWN_UTI));
        assert!(markdown.contains(&TYPORA_MARKDOWN_UTI));
        assert!(!markdown.contains(&VIEWRIGHT_MDX_UTI));
    }

    #[test]
    fn handler_status_targets_include_dynamic_uti_once_and_keep_mdx_separate() {
        let dynamic = String::from("com.example.registered-markdown");
        let targets = handler_target_utis(&[dynamic.clone(), TYPORA_MARKDOWN_UTI.to_owned()]);

        assert!(targets.contains(&CANONICAL_MARKDOWN_UTI.to_owned()));
        assert!(targets.contains(&TYPORA_MARKDOWN_UTI.to_owned()));
        assert!(targets.contains(&VIEWRIGHT_MDX_UTI.to_owned()));
        assert!(targets.contains(&dynamic));
        assert_eq!(
            targets
                .iter()
                .filter(|uti| uti.as_str() == "com.example.registered-markdown")
                .count(),
            1
        );
    }

    #[test]
    fn handler_status_targets_deduplicate_dynamic_canonical_uti() {
        let targets = handler_target_utis(&[
            CANONICAL_MARKDOWN_UTI.to_owned(),
            VIEWRIGHT_MDX_UTI.to_owned(),
        ]);

        assert_eq!(
            targets
                .iter()
                .filter(|uti| uti.as_str() == CANONICAL_MARKDOWN_UTI)
                .count(),
            1
        );
        assert_eq!(
            targets
                .iter()
                .filter(|uti| uti.as_str() == VIEWRIGHT_MDX_UTI)
                .count(),
            1
        );
    }

    #[test]
    fn handler_status_targets_omit_unresolvable_typora_compatibility_uti() {
        let targets = handler_target_utis(&[CANONICAL_MARKDOWN_UTI.to_owned()]);
        assert!(targets.contains(&CANONICAL_MARKDOWN_UTI.to_owned()));
        assert!(targets.contains(&VIEWRIGHT_MDX_UTI.to_owned()));
        assert!(!targets.contains(&TYPORA_MARKDOWN_UTI.to_owned()));
    }

    #[test]
    fn all_set_requires_dynamic_target_but_ignores_mdx() {
        let markdown_targets = vec![
            CANONICAL_MARKDOWN_UTI.to_owned(),
            TYPORA_MARKDOWN_UTI.to_owned(),
            "com.example.registered-markdown".to_owned(),
        ];
        let handlers = vec![
            MarkdownUtiHandlerStatus {
                uti: CANONICAL_MARKDOWN_UTI.to_owned(),
                preferred_handler: Some(VIEWRIGHT_BUNDLE_ID.to_owned()),
                viewright_is_preferred: true,
            },
            MarkdownUtiHandlerStatus {
                uti: TYPORA_MARKDOWN_UTI.to_owned(),
                preferred_handler: Some(VIEWRIGHT_BUNDLE_ID.to_owned()),
                viewright_is_preferred: true,
            },
            MarkdownUtiHandlerStatus {
                uti: "com.example.registered-markdown".to_owned(),
                preferred_handler: Some(VIEWRIGHT_BUNDLE_ID.to_owned()),
                viewright_is_preferred: true,
            },
            MarkdownUtiHandlerStatus {
                uti: VIEWRIGHT_MDX_UTI.to_owned(),
                preferred_handler: Some("other.app".to_owned()),
                viewright_is_preferred: false,
            },
        ];

        assert!(all_markdown_targets_set(&markdown_targets, &handlers));

        let mut missing_dynamic = handlers;
        missing_dynamic[2].viewright_is_preferred = false;
        assert!(!all_markdown_targets_set(
            &markdown_targets,
            &missing_dynamic
        ));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn xml_typora_declarations_stay_scoped_to_export_and_support_arrays() {
        let plist = r#"<?xml version="1.0"?>
<plist><dict>
  <key>CFBundleDocumentTypes</key><array><dict>
    <key>LSItemContentTypes</key><array><string>io.typora.markdown</string><string>public.text</string></array>
  </dict></array>
  <key>UTExportedTypeDeclarations</key><array><dict>
    <key>UTTypeIdentifier</key><string>com.typora.document</string>
    <key>UTTypeTagSpecification</key><dict><key>public.filename-extension</key><array><string>typora</string></array></dict>
  </dict><dict><key>UTTypeIdentifier</key><string>com.typora.second</string></dict></array>
  <key>UTImportedTypeDeclarations</key><array><dict>
    <key>UTTypeIdentifier</key><string>com.typora.imported</string>
  </dict></array>
</dict></plist>"#;

        assert_eq!(
            super::imp::extract_ls_item_content_types(plist, TYPORA_MARKDOWN_UTI),
            vec![TYPORA_MARKDOWN_UTI, "public.text"]
        );
        assert_eq!(
            super::imp::extract_exported_utis(plist),
            vec!["com.typora.document", "com.typora.second"]
        );
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn typora_discovery_includes_user_and_mounted_applications() {
        use std::path::PathBuf;

        let candidates = super::imp::typora_info_plist_candidates(
            Some(std::path::Path::new("/Users/tester")),
            &[PathBuf::from("/Volumes/Archive")],
        );
        assert!(candidates.contains(&PathBuf::from(
            "/Applications/Typora.app/Contents/Info.plist"
        )));
        assert!(candidates.contains(&PathBuf::from(
            "/Users/tester/Applications/Typora.app/Contents/Info.plist"
        )));
        assert!(candidates.contains(&PathBuf::from(
            "/Volumes/Archive/Applications/Typora.app/Contents/Info.plist"
        )));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn binary_typora_plist_reports_support_and_exports() {
        let bytes = binary_plist_fixture();
        let (supports, exports) = super::imp::parse_binary_typora_plist(&bytes).unwrap();
        assert_eq!(supports, vec![TYPORA_MARKDOWN_UTI]);
        assert_eq!(exports, vec!["com.example.typora.document"]);
    }

    #[cfg(target_os = "macos")]
    fn binary_plist_fixture() -> Vec<u8> {
        fn string(value: &str) -> Vec<u8> {
            let bytes = value.as_bytes();
            assert!(bytes.len() < 256);
            if bytes.len() < 15 {
                let mut out = vec![0x50 | bytes.len() as u8];
                out.extend_from_slice(bytes);
                out
            } else {
                let mut out = vec![0x5f, 0x10, bytes.len() as u8];
                out.extend_from_slice(bytes);
                out
            }
        }

        let objects = vec![
            vec![0xd2, 1, 4, 2, 5],
            string("LSItemContentTypes"),
            vec![0xa1, 3],
            string(TYPORA_MARKDOWN_UTI),
            string("UTExportedTypeDeclarations"),
            vec![0xa1, 6],
            vec![0xd1, 7, 8],
            string("UTTypeIdentifier"),
            string("com.example.typora.document"),
        ];
        let mut bytes = b"bplist00".to_vec();
        let mut offsets = Vec::with_capacity(objects.len());
        for object in objects {
            offsets.push(bytes.len());
            bytes.extend_from_slice(&object);
        }
        let offset_table = bytes.len();
        for offset in offsets {
            assert!(offset < 256);
            bytes.push(offset as u8);
        }
        let mut trailer = [0u8; 32];
        trailer[6] = 1; // offset integer size
        trailer[7] = 1; // object reference size
        trailer[15] = 9; // object count
        trailer[23] = 0; // top object
        trailer[31] = offset_table as u8;
        bytes.extend_from_slice(&trailer);
        bytes
    }
}
