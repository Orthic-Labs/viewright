> Historical (2026-07-05). Current state: docs/MAC-RELEASE-HANDOFF.md.

# Handover → Mac agent: ship ViewRight 0.1.6 (macOS DMG)

Windows 0.1.6 is fully shipped (signed installer on R2, site + changelog live). The macOS half is
outstanding — the site still points Mac users at **0.1.3**. Your job: build/sign/notarize/staple the
**0.1.6** universal DMG, publish it to R2, repoint the Mac site links, and dogfood the new features on
WKWebView.

**Do NOT bump the version.** The repo is already at **0.1.6** (`package.json` / `tauri.conf.json` /
`src-tauri/Cargo.toml`, committed for the Windows build). Mac ships the *same* 0.1.6 source — just
`git pull` and build. A bump would fork the two platforms.

---

## 0. Sync first

```bash
cd ~/claude && git pull                 # studio workspace (shared tools/scripts)
cd ~/claude/viewright && git pull        # app repo — must show version 0.1.6
cd ~/claude/rightapps && git pull        # marketing site
node -p "require('/Users/adrdsouza/claude/viewright/package.json').version"   # expect 0.1.6
```

If `viewright` version is not 0.1.6, stop — something's out of sync.

## 1. Build the signed + notarized + stapled DMG

Canonical recipe: `docs/MAC_DEVELOPER_ID_SIGNING.md` + `~/claude/docs/BRANDED-SIGNED-DMG.md`.

- Signing identity: `Developer ID Application: Adrian D'souza (6KLGD3LLKF)`.
- notarytool Keychain profile: `apple-dev-notary` (do not request/print the app-specific password).
- The build emits updater artifacts (`createUpdaterArtifacts: true`), which need the shared Right Suite
  updater key from the Keychain:

```bash
export TAURI_SIGNING_PRIVATE_KEY="$(security find-generic-password -a "$USER" -s rightsuite-updater-key -w)"
cd ~/claude/viewright && pnpm build:mac       # scripts/build-mac-notarized.sh: sign → notarize → staple → verify
```

Output DMG: `src-tauri/target/release/bundle/dmg/ViewRight_0.1.6_universal.dmg`.

**Hard rule:** the Mac artifact MUST be signed + notarized + stapled before any R2 upload. Never label an
unsigned build a release. `pnpm build:mac:unsigned` is local/CI smoke only.

## 2. Verify the artifact (before upload)

```bash
xcrun stapler validate src-tauri/target/release/bundle/dmg/ViewRight_0.1.6_universal.dmg
# mount + assess (the RightKit publish step checks this too, but confirm first):
#   spctl --assess --type execute --verbose ViewRight.app  → "accepted, source=Notarized Developer ID"
#   lipo <app>/Contents/MacOS/viewright -verify_arch x86_64 arm64  → universal
```

Capture the DMG **SHA-256** and **byte size** — you'll need them for the site card + state.md:

```bash
shasum -a 256 src-tauri/target/release/bundle/dmg/ViewRight_0.1.6_universal.dmg
stat -f '%z bytes' src-tauri/target/release/bundle/dmg/ViewRight_0.1.6_universal.dmg
```

## 3. Publish to R2 + swap out 0.1.3

`pnpm run release:upload:patch:mac` runs RightKit `right-release publish-update` (provider `r2-rightapps`). It checks
configured publisher input hashes against the sealed artifact, uploads to the public bucket, then verifies live R2 bytes
and RightApps version/tier. On macOS source the profile first:

```bash
cd ~/claude/viewright && source ~/.zshrc && pnpm run release:upload:patch:mac
```

This puts the DMG at `rightapps-downloads/viewright/installers/mac/0.1.6/ViewRight_0.1.6_universal.dmg`
→ `https://pub-6c73208d46c245a9b4881d5e02f6b618.r2.dev/viewright/installers/mac/0.1.6/ViewRight_0.1.6_universal.dmg`.

Then delete the stale 0.1.3 Mac object (bucket should hold exactly one Mac + one Windows installer):

```bash
export CLOUDFLARE_ACCOUNT_ID=03ae77ccd7a07bcbb2dcfde47fa7ba3a
npx wrangler@4 r2 object delete "rightapps-downloads/viewright/installers/mac/0.1.3/ViewRight_0.1.3_universal.dmg" --remote
# confirm: 0.1.3 → 404, 0.1.6 → 200
curl -s -o /dev/null -w "%{http_code}\n" "https://pub-6c73208d46c245a9b4881d5e02f6b618.r2.dev/viewright/installers/mac/0.1.6/ViewRight_0.1.6_universal.dmg"
```

## 4. Repoint the Mac site links (rightapps repo)

The Windows links are already 0.1.6; only the **Mac** references are stale at 0.1.3. Edit in
`~/claude/rightapps/viewright/`:

- `src/routes/downloads/index.tsx` — the **macOS** card: `Version 0.1.6`, new **SHA-256**, new **size**,
  and the DMG URL `…/mac/0.1.6/ViewRight_0.1.6_universal.dmg`.
- `src/routes/index.tsx` — the homepage `Mac DMG` href → `…/mac/0.1.6/…`.
- `public/llms.txt` — the `Universal Mac DMG:` line → `…/mac/0.1.6/…`.
- `src/routes/changelog/index.tsx` — in the top **0.1.6** panel, change
  "the Mac DMG follows shortly" to note the Mac DMG is now 0.1.6, and update the lede line
  `Current public installers are version 0.1.6 (Windows) and 0.1.6 (Mac).`

Build + push + deploy on the box (Hetzner, per `rightapps/docs/SITES-DEPLOYMENT.md`):

```bash
cd ~/claude/rightapps/viewright && pnpm build           # sitemap preflight must pass (pm2 step failing locally is fine)
cd ~/claude/rightapps && git add -A && git commit -m "feat(viewright): Mac download links → 0.1.6" && git push
ssh vendure "cd ~/sites/rightapps && git pull --ff-only && cd viewright && pnpm build && pm2 restart viewright-site"
```

Verify live:

```bash
cd ~/claude/viewright && node scripts/check-live-commerce-routes.mjs      # expects the Windows 0.1.6 name; still fine
curl -s https://viewright.cc/downloads/ | grep -o "installers/mac/0\.1\.[0-9]"   # → mac/0.1.6
```

## 5. Record evidence (app repo)

Update `state.md`: add the DMG SHA-256 + size to the release block (there is already a Windows
`Current root installer` block — add a Mac DMG line alongside it), and note the Mac 0.1.6 R2 upload +
0.1.3 deletion. Commit + push.

---

## 6. Dogfood on macOS — the reason a Mac build matters (verify by hand)

These shipped in 0.1.4–0.1.6 and have only been proven on Windows/WebView2. **WKWebView differs** — check
each on the installed Mac app:

1. **Document context menu** (new in 0.1.6). Right-click a Markdown/txt/PDF document surface → expect
   Cut / Copy / Paste / Select all (Cut/Paste only on editable). This is a custom React menu
   (`src/app/DocumentContextMenu.tsx`), cross-platform — should work identically. Confirm it does.
2. **HTML preview native menu — THE risk on Mac.** `src-tauri/src/context_menu.rs` is
   `#[cfg(target_os = "windows")]` ONLY — the "View source" / Inspect grafting does NOT run on macOS.
   Right-click inside an **interactive** HTML preview on Mac and confirm what WKWebView shows, and that
   the custom document menu does **not** shadow it (the iframe guard in DocumentContextMenu should keep
   it off the iframe). The **safe** HTML preview uses its own JS inspect menu (`HtmlViewer.tsx`), which is
   cross-platform. If interactive-preview inspect/view-source is missing or wrong on Mac, flag it — Adrian
   cares about this ("without compromise").
3. **Dark-theme caret** — open a Markdown file, dark theme, confirm the text cursor is clearly visible
   (was invisible pre-0.1.5).
4. **Find focus** — Cmd+F focuses the find box immediately (type lands in the box, not the document).
5. **MRU tab close** — close the active tab (Cmd+W) → focus returns to the most-recently-used tab, not an
   empty window.
6. **Copy button** — the bottom-left `copy` button on Markdown copies the whole document.
7. General macOS surface: file associations, drag-drop, traffic-light chrome, Keychain license storage,
   quit guard, session restore — the standard `docs/GO-TO-MARKET.md` Mac dogfood checklist.

## 7. Notes / gotchas

- The Rust + all TS is identical to the shipped Windows 0.1.6 — `pnpm verify` is already green on this
  tree; you do not need to re-run the full gate unless you change code.
- The box `viewright` site has no `CLOUDFLARE_ZONE_ID` / token in its `.env.production`, so deploys skip
  the Cloudflare edge purge. Live checks have been passing regardless; if a stale page shows, purge
  manually or add those to the box `.env.production`.
- Windows 0.1.6 evidence for cross-reference: SHA-256
  `A27E81DB119FC0BA67E01C192E8FD25152769B8296DB65A2A9B5C157A3E025A9`, 8,101,264 bytes, Authenticode Valid.
- No updater bundle is distributed (installer-only, per Adrian) — `publish-update` uploads only the public
  DMG; do not `--register` an updater manifest.
