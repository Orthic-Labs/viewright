# ViewRight — In-App Diagnostics Surface (opt-in support log)

Status: PROPOSAL (separate, smaller deliverable from the tab-lifecycle work).

## Problem

The telemetry ring buffer (`window.vrTelemetry()`; legacy `window.rrTelemetry()` remains as an alias — uncaught errors, unhandled rejections, reload
reasons, perf marks, persisted in localStorage) is only reachable via the console. **F12 only opens
WebView2 devtools for the URL/web preview; on a disk HTML doc F12 toggles the source drawer**, so most
users can't reach the log. We need an in-app way for a user to see and (optionally) send diagnostics —
fully opt-in, no silent phone-home.

## Design: Settings → Diagnostics

- A new **Diagnostics** section in the existing Settings panel (alongside Theme/Typography/Editor/
  Privacy/About).
- **Log viewer:** render the persisted ring buffer (newest first) in a scrollable, monospace, copyable
  view. Each row: timestamp · kind (error/rejection/load/perf/event) · message · detail. Honors the
  existing `diagnostics` privacy toggle (off → buffer is empty, nothing to show).
- **Actions:**
  - **Copy log** — copy the full JSON (or a readable text dump) to the clipboard.
  - **Email to support** — opens `mailto:hell@viewright.cc` prefilled with subject
    `ViewRight diagnostics — <version>` and a short body. Because `mailto` bodies are length-limited and
    can't attach files, the flow is: copy the log to the clipboard AND open the prefilled email, with one
    line in the body: *"Paste the copied diagnostics below."* The user pastes + sends from their own mail
    client. (Optional later: write the log to a temp `.txt` and reveal it so they can attach it.)
  - **Clear log** — wipes the ring buffer (already exists as `clearTelemetry` / `window.vrClearTelemetry`).
- **Privacy guarantees (must hold):**
  - The app NEVER sends anything itself — the only egress is the user's own mail client, user-initiated.
  - No PII beyond what's already in the log (paths/filenames may appear in error details — note this in
    the panel so the user can review before sending).
  - Respects the `diagnostics` toggle; with it off there's nothing to view or send.

## Implementation notes

- `telemetry.ts` already owns the ring buffer (`KEY = "vr.telemetry"`, `MAX = 80`) + `clearTelemetry`.
  Add a small `readTelemetry(): Entry[]` export (currently exposed only as `window.vrTelemetry`).
- New `DiagnosticsSection.tsx` under settings; reads `readTelemetry()`, renders rows, wires the three
  actions. `mailto` built with `encodeURIComponent` on subject only (keep body tiny).
- App version comes from the Tauri/package version already shown in About.
- No Rust change required (clipboard write uses the existing browser clipboard; if that's unreliable in
  WebView2 we already have a Rust clipboard path to reuse).

## Acceptance

- Settings → Diagnostics shows recent errors after a forced error.
- "Email to support" opens the user's mail client to `hell@viewright.cc` with the log on the clipboard.
- With the Privacy → diagnostics toggle OFF, the panel shows "Diagnostics logging is off" and no data.
- Nothing leaves the machine without the user clicking send in their own mail client.
