# The page refuses eval and remote scripts under its content security policy
Covers: #65 · Platforms: both
App state: run on the installed app's real data under a snapshot, and restore and verify it afterwards (`docs/TESTING.md`, data rule). Never use a separate Home folder, profile or data folder.
Sample files: `docs/qa/fixtures/shell-recovery/docs/a.md` (bytes `# Policy`, a blank line, `body`, and a newline).

## 1. The main page refuses eval and a remote script

| Step | Do | Expected |
|---|---|---|
| 1 | Create `docs/a.md` from the fixture. | The file exists with the fixture bytes. |
| 2 | Open `a.md` with File > Open. | The tab `a.md` is selected (path ending `/docs/a.md`). The page shows "Policy" and "body". The app keeps working: the document is readable and the window responds to clicks. |

The policy checks themselves are run inside the page with JavaScript. A mouse and keyboard tester has no visible way to see them, so their outcome is not judged here. They are listed below.

## Not observable from outside

- Run-time string evaluation: the policy must make indirect `eval` and `new Function` throw. The probe returns `{"eval": true, "function": true}`. Source: `src-tauri/qa-e2e/tests/shell_recovery.rs:69-84`.
- A remote script (`https://127.0.0.1:9/viewright-csp-probe.js`) injected into the page must be blocked by a `securitypolicyviolation` for `script-src`, and it must never load. Source: `shell_recovery.rs:86-127`. If the policy were missing the script would error instead, which the source treats as a failure. The tester sees no visible effect either way.
- Not driven, per the source header (`shell_recovery.rs:13-21`): issue #248, a forced panic logged through the crash sink (no panic trigger is registered in the qa-native build); issue #245, a real OCR pass (no scanned-page fixture, and the OCR version is unpublished); issue #380, the legal receipt write (the native receipt write fails startup by design, so no failure can be injected in a running session).
- MDX rendering under the production policy is a separate journey, `mdx_preview.rs`, per `shell_recovery.rs:10-11`.
