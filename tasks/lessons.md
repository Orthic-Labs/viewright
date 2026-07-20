# Lessons

- “Compact” settings means the complete default state fits without scrolling at the supported dialog size. Put identity/contact information first, collapse status and actions into rows, and verify `scrollHeight <= clientHeight` in rendered QA before any release build.
- When a bug report shows native Tauri/WebView2 behavior, verify the native boundary directly or add a red/green guard for the exact native surface before handing it back. Browser-only QA and mocked compiler tests are not sufficient for CSP, file-broker, installer, or WebView runtime failures.
- For public Right Suite R2 installer uploads, use the Windows User-scope `CLOUDFLARE_API_TOKEN` with `npx wrangler@4 r2 object put ... --remote`; do not treat the backend-only S3 `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` pair as a workstation release prerequisite. Verify the public download SHA-256 after upload.
