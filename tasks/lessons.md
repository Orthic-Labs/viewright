# Lessons

- When a bug report shows native Tauri/WebView2 behavior, verify the native boundary directly or add a red/green guard for the exact native surface before handing it back. Browser-only QA and mocked compiler tests are not sufficient for CSP, file-broker, installer, or WebView runtime failures.
