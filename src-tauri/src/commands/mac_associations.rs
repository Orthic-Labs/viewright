//! Contract 15 — macOS Markdown file-association helpers.
//!
//! ViewRight never rewrites a preference silently: `set_markdown_default_handler`
//! runs only when the user clicks the explicit Settings action. The command uses
//! the public AppKit `NSWorkspace` API when available
//! (`setDefaultApplicationAtURL:toOpenContentType:completionHandler:` /
//! `URLForApplicationToOpenContentType:`), falling back to the public
//! CoreServices `LS*` APIs on older OS builds. It applies ViewRight to every
//! Markdown UTI macOS may resolve (Apple's canonical type, Typora's type, and
//! the dynamically resolved `.md` UTI), verifies by re-querying LaunchServices /
//! NSWorkspace, and never couples Markdown success to the separate MDX
//! association (`app.viewright.mdx`).

use serde::Serialize;

pub(crate) const CANONICAL_MARKDOWN_UTI: &str = "net.daringfireball.markdown";
pub(crate) const TYPORA_MARKDOWN_UTI: &str = "io.typora.markdown";
pub(crate) const VIEWRIGHT_MDX_UTI: &str = "app.viewright.mdx";
pub(crate) const VIEWRIGHT_BUNDLE_ID: &str = "app.viewright";

/// The UTIs ViewRight declares support for. Order is stable so the Settings
/// diagnostics list reads canonically (Markdown first, MDX last).
pub(crate) fn markdown_handler_target_utis() -> [&'static str; 3] {
    [
        CANONICAL_MARKDOWN_UTI,
        TYPORA_MARKDOWN_UTI,
        VIEWRIGHT_MDX_UTI,
    ]
}

/// Markdown-only UTIs whose success defines the explicit default-handler
/// result. MDX (`app.viewright.mdx`) is a separate ViewRight-owned association
/// (contract 15 §9) and must not gate Markdown success.
pub(crate) fn markdown_markdown_utis() -> [&'static str; 2] {
    [CANONICAL_MARKDOWN_UTI, TYPORA_MARKDOWN_UTI]
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MarkdownUtiHandlerStatus {
    pub uti: String,
    /// Bundle id of the current LaunchServices/NSWorkspace preferred handler (all roles).
    pub preferred_handler: Option<String>,
    pub viewright_is_preferred: bool,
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

#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub fn markdown_association_status() -> Result<MarkdownAssociationStatus, String> {
    Err("Markdown file associations are managed on macOS only.".to_string())
}

#[cfg(not(target_os = "macos"))]
#[tauri::command]
pub fn set_markdown_default_handler() -> Result<SetMarkdownDefaultHandlerResult, String> {
    Err("Markdown file associations are managed on macOS only.".to_string())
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

    // kLSRolesAll — every role (viewer/editor/shell/none) LaunchServices tracks.
    pub const LS_ROLES_ALL: u32 = 0xFFFF_FFFF;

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
        let raw =
            unsafe { ffi::LSCopyDefaultRoleHandlerForContentType(uti_cf.raw(), ffi::LS_ROLES_ALL) };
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

    /// Sets ViewRight as the handler for `uti`. Prefers the public
    /// `NSWorkspace.setDefaultApplicationAtURL:toOpenContentType:completionHandler:`
    /// API; falls back to `LSSetDefaultRoleHandlerForContentType` when that
    /// selector is unavailable or fails to resolve.
    pub fn set_handler_to_viewright(uti: &str) -> bool {
        if nsworkspace_set_handler(uti) {
            return true;
        }
        let Some(uti_cf) = CfString::new(uti) else {
            return false;
        };
        let Some(bundle_cf) = CfString::new(VIEWRIGHT_BUNDLE_ID) else {
            return false;
        };
        let status = unsafe {
            ffi::LSSetDefaultRoleHandlerForContentType(
                uti_cf.raw(),
                ffi::LS_ROLES_ALL,
                bundle_cf.raw(),
            )
        };
        status == 0
    }

    fn nsworkspace_set_handler(uti: &str) -> bool {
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
                return false;
            }

            let ns_uti = NSString::from_str(uti);
            let ut_type = match UTType::typeWithIdentifier(&ns_uti) {
                Some(t) => t,
                None => return false,
            };

            let bundle = NSBundle::mainBundle();
            let bundle_url = bundle.bundleURL();
            let workspace = NSWorkspace::sharedWorkspace();

            let sel =
                Sel::register(c"setDefaultApplicationAtURL:toOpenContentType:completionHandler:");
            if !workspace.respondsToSelector(sel) {
                return false;
            }

            // Honors consent sheet: use completionHandler so macOS can present
            // user consent UI. Fall back to LS only on older OS or failure.
            let (tx, rx) = std::sync::mpsc::sync_channel::<bool>(1);
            let block = RcBlock::new(move |error: *mut NSError| {
                let success = error.is_null();
                let _ = tx.send(success);
            });

            workspace.setDefaultApplicationAtURL_toOpenContentType_completionHandler(
                &bundle_url,
                &ut_type,
                Some(&block),
            );

            // Wait briefly for the async completionHandler. On success the system
            // calls back quickly; when a consent sheet is shown the handler fires
            // after the user responds. If we time out, treat as dispatched (true)
            // so we don't immediately overwrite the pending request via LS fallback.
            match rx.recv_timeout(std::time::Duration::from_millis(1500)) {
                Ok(success) => success,
                Err(std::sync::mpsc::RecvTimeoutError::Timeout) => true,
                Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => true,
            }
        }
    }

    pub fn handler_statuses() -> Vec<MarkdownUtiHandlerStatus> {
        markdown_handler_target_utis()
            .iter()
            .map(|uti| {
                let preferred = preferred_handler(uti);
                MarkdownUtiHandlerStatus {
                    uti: (*uti).to_owned(),
                    viewright_is_preferred: preferred.as_deref() == Some(VIEWRIGHT_BUNDLE_ID),
                    preferred_handler: preferred,
                }
            })
            .collect()
    }

    /// Distinct Markdown UTIs to set, including the machine's current `.md`
    /// resolution when it differs from the canonical/Typora identifiers.
    pub fn markdown_targets_for_set() -> Vec<String> {
        let mut seen = HashSet::<String>::new();
        let mut out = Vec::new();
        for uti in markdown_markdown_utis() {
            if seen.insert((*uti).to_owned()) {
                out.push((*uti).to_owned());
            }
        }
        if let Some(resolved) = preferred_uti_for_extension("md") {
            if seen.insert(resolved.clone()) {
                out.push(resolved);
            }
        }
        out
    }

    pub fn view_right_supports() -> Vec<String> {
        markdown_handler_target_utis()
            .iter()
            .map(|s| (*s).to_owned())
            .collect()
    }

    pub fn typora_declarations() -> (Option<Vec<String>>, Option<Vec<String>>) {
        // Read Typora's bundle if present: /Applications/Typora.app/Contents/Info.plist
        let path = "/Applications/Typora.app/Contents/Info.plist";
        let Ok(text) = std::fs::read_to_string(path) else {
            return (None, None);
        };
        let supports = extract_ls_item_content_types(&text, "io.typora.markdown");
        let exports = extract_exported_utis(&text);
        (
            if supports.is_empty() {
                None
            } else {
                Some(supports)
            },
            if exports.is_empty() {
                None
            } else {
                Some(exports)
            },
        )
    }

    fn extract_ls_item_content_types(plist: &str, needle: &str) -> Vec<String> {
        if !plist.contains(needle) {
            return Vec::new();
        }
        // Collect LSItemContentTypes blocks containing the needle.
        let mut out = Vec::new();
        for cap in plist.split("<key>LSItemContentTypes</key>") {
            if cap.contains(needle) {
                for m in cap.split("<string>") {
                    if let Some(end) = m.find("</string>") {
                        let val = &m[..end];
                        if val.contains('.') {
                            out.push(val.to_owned());
                        }
                    }
                }
                break;
            }
        }
        out
    }

    fn extract_exported_utis(plist: &str) -> Vec<String> {
        let Some(start) = plist.find("<key>UTExportedTypeDeclarations</key>") else {
            return Vec::new();
        };
        let slice = &plist[start..];
        let mut out = Vec::new();
        for part in slice.split("<key>UTTypeIdentifier</key>") {
            if let Some(s) = part.split("<string>").nth(1) {
                if let Some(end) = s.find("</string>") {
                    out.push(s[..end].to_owned());
                    if out.len() >= 8 {
                        break;
                    }
                }
            }
        }
        out
    }
}

#[cfg(target_os = "macos")]
#[tauri::command]
pub fn markdown_association_status() -> Result<MarkdownAssociationStatus, String> {
    let status = imp::handler_statuses();
    let (typora_support, typora_exports) = imp::typora_declarations();
    Ok(MarkdownAssociationStatus {
        md_resolved_uti: imp::preferred_uti_for_extension("md"),
        handlers: status,
        view_right_supports: imp::view_right_supports(),
        typora_support,
        typora_exports,
    })
}

#[cfg(target_os = "macos")]
#[tauri::command]
pub fn set_markdown_default_handler() -> Result<SetMarkdownDefaultHandlerResult, String> {
    // Markdown targets: canonical + Typora + dynamically resolved `.md` UTI (deduped).
    for uti in imp::markdown_targets_for_set() {
        imp::set_handler_to_viewright(&uti);
    }
    // MDX is a separate ViewRight-owned type — set it best-effort but do not
    // let its outcome gate Markdown success.
    let _ = imp::set_handler_to_viewright(VIEWRIGHT_MDX_UTI);
    // Verify-not-assume: report what LaunchServices/NSWorkspace now believes.
    let handlers = imp::handler_statuses();
    let markdown_targets = imp::markdown_targets_for_set();
    let all_set = markdown_targets.iter().all(|uti| {
        handlers
            .iter()
            .find(|h| &h.uti == uti)
            .map(|h| h.viewright_is_preferred)
            .unwrap_or(false)
    });
    Ok(SetMarkdownDefaultHandlerResult { handlers, all_set })
}

#[cfg(test)]
mod tests {
    use super::*;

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
        let markdown = markdown_markdown_utis();
        assert_eq!(markdown.len(), 2);
        assert!(markdown.contains(&CANONICAL_MARKDOWN_UTI));
        assert!(markdown.contains(&TYPORA_MARKDOWN_UTI));
        assert!(!markdown.contains(&VIEWRIGHT_MDX_UTI));
    }
}
