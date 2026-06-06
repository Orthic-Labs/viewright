//! Windows/WebView2 only: graft a "View source" item onto the NATIVE context menu of the interactive
//! HTML preview iframe (`about:srcdoc`). This puts the engine's own "Inspect element" (which correctly
//! targets the opaque-origin iframe) and ViewRight's editable source-jump in ONE menu — no Shift
//! modifier. Selecting it emits `viewright:context-view-source`, and the frontend reveals the element
//! the in-iframe bridge captured on right-click. Scoped to `about:srcdoc` so it never appears on
//! right-clicks in ViewRight's own React UI.

#[cfg(target_os = "windows")]
pub fn install_view_source_context_item(window: &tauri::WebviewWindow, app: tauri::AppHandle) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{
        ICoreWebView2Environment9, ICoreWebView2_11, ICoreWebView2_2,
        COREWEBVIEW2_CONTEXT_MENU_ITEM_KIND, COREWEBVIEW2_CONTEXT_MENU_ITEM_KIND_COMMAND,
        COREWEBVIEW2_CONTEXT_MENU_ITEM_KIND_SUBMENU,
    };
    use webview2_com::{ContextMenuRequestedEventHandler, CustomItemSelectedEventHandler};
    use windows::core::{Interface, HSTRING, PWSTR};
    use windows::Win32::System::Com::IStream;

    let _ = window.with_webview(move |webview| unsafe {
        let core = match webview.controller().CoreWebView2() {
            Ok(c) => c,
            Err(_) => return,
        };
        let wv11 = match core.cast::<ICoreWebView2_11>() {
            Ok(c) => c,
            Err(_) => return, // ContextMenuRequested unsupported on this runtime — skip silently
        };

        let handler = ContextMenuRequestedEventHandler::create(Box::new(move |sender, args| {
            let (Some(core2), Some(args)) = (sender, args) else {
                return Ok(());
            };
            // Only the interactive iframe (about:srcdoc) — never VR's app shell.
            let target = args.ContextMenuTarget()?;
            let mut frame_uri = PWSTR::null();
            target.FrameUri(&mut frame_uri)?;
            let frame = if frame_uri.is_null() {
                String::new()
            } else {
                frame_uri.to_string().unwrap_or_default()
            };
            if frame != "about:srcdoc" {
                return Ok(());
            }

            // Build the custom item from the environment that created this webview.
            let env: ICoreWebView2Environment9 =
                core2.cast::<ICoreWebView2_2>()?.Environment()?.cast()?;
            let label = HSTRING::from("View source");
            let item = env.CreateContextMenuItem(
                &label,
                None::<&IStream>,
                COREWEBVIEW2_CONTEXT_MENU_ITEM_KIND_COMMAND,
            )?;

            let app_for_item = app.clone();
            let mut sel_token: i64 = 0;
            item.add_CustomItemSelected(
                &CustomItemSelectedEventHandler::create(Box::new(move |_sender, _args| {
                    use tauri::Emitter;
                    let _ = app_for_item.emit("viewright:context-view-source", ());
                    Ok(())
                })),
                &mut sel_token,
            )?;

            let items = args.MenuItems()?;
            // Tidy: drop empty submenus (e.g. the "More tools" submenu, which is empty in this minimal
            // preview context). Iterate from the end so removals don't shift unscanned indices.
            let mut count: u32 = 0;
            items.Count(&mut count)?;
            let mut i = count;
            while i > 0 {
                i -= 1;
                let Ok(existing) = items.GetValueAtIndex(i) else {
                    continue;
                };
                let mut kind = COREWEBVIEW2_CONTEXT_MENU_ITEM_KIND(0);
                if existing.Kind(&mut kind).is_ok()
                    && kind == COREWEBVIEW2_CONTEXT_MENU_ITEM_KIND_SUBMENU
                {
                    if let Ok(children) = existing.Children() {
                        let mut child_count: u32 = 0;
                        if children.Count(&mut child_count).is_ok() && child_count == 0 {
                            let _ = items.RemoveValueAtIndex(i);
                        }
                    }
                }
            }
            // Append "View source" at the end.
            let mut new_count: u32 = 0;
            items.Count(&mut new_count)?;
            items.InsertValueAtIndex(new_count, &item)?;
            Ok(())
        }));

        let mut token: i64 = 0;
        let _ = wv11.add_ContextMenuRequested(&handler, &mut token);
    });
}

#[cfg(not(target_os = "windows"))]
pub fn install_view_source_context_item(_window: &tauri::WebviewWindow, _app: tauri::AppHandle) {}
