> Historical (2026-10-04). Current state: state.md.

# Redesign vs live R2 — intuitiveness & accessibility audit (2026-10-04)

**Compared:** live R2 release **0.1.111** (`cfa7677c`, the build users have) vs current **0.1.142**
(`3771ea32`). Both run from source in hidden browser QA at 1366×768, same fixtures, macOS mode.
Evidence: screenshots + per-format control census in the session scratchpad (`audit/results.json`).

## Verdict

The redesign **regressed the core workflow**. 0.1.111 is a live editor: open a Markdown/HTML/image
file and you can type, format, crop or annotate immediately with every tool in view. 0.1.142 opens
everything in a **Read** mode that hides the tools and blocks typing until you find and click
**Edit**. That is the opposite of the product's point (inline editing with no extra steps) and it
is the single biggest intuitiveness loss. Accessibility mechanics improved; discoverability got worse.

## Measured per format (visible controls on open)

| Format | 0.1.111 editable on open | 0.1.142 editable on open | Tools visible on open, 0.1.111 → 0.1.142 |
|---|---|---|---|
| Markdown | **yes** | **no** (Read) | 47 → 20. Gone until Edit: headings, bold/italic/strike/code/highlight, lists, task, quote, move block, link, image, code/math/mermaid, Insert, Properties, Links, **Source** |
| Plain text | yes | yes | unchanged |
| HTML | source/edit reachable | no | lost **Toggle source**, **Edit** menu, autosave, save |
| PDF | tools always visible | Markup mode | lost visible Edit text, Add text, Highlight, Draw, Image stamp (behind Markup) |
| Image | tools always visible | no (Read) | 28 → 18. Lost Crop, Adjust, Rotate, Flip, Text, Export size, Undo/Redo, Reset, paint (behind Edit) |

## Intuitiveness — losses

1. **Read/Edit mode gate (critical).** New concept users never needed; adds a click before any
   edit; ⌘B / typing silently do nothing in Read; the floating bar only appears after switching.
2. **Markdown Source toggle hidden in Read** — the "Source" pill disappears from the title bar.
3. **Save and autosave are no longer visible.** 0.1.111 showed `autosave on/off` + `save` + word
   count in the status bar; 0.1.142 has ⌘S/menu only and autosave buried in Settings → Editor.
   Unsaved state shrank to a small "— Edited" subtitle and a dot.
4. **HTML lost its in-window Edit menu and Source toggle** in Read.
5. **"Aa" + Theme + Info** add three new top-right concepts while the everyday tools left the screen.

## Intuitiveness — gains worth keeping

- Real document title with kind + Edited state; fuller sidebar names; collapsible sections intact.
- Floating, compact format bar (one style menu instead of H1–H6 strip, one Insert menu).
- Native macOS menu bar with per-document Format/Insert; Spotlight-style palette; Start page.

## Accessibility

| Area | 0.1.111 | 0.1.142 |
|---|---|---|
| Unnamed visible controls | 0 | 0 |
| Targets under 24px (md / pdf / image) | 8 / 17 / 3 | 3 / 2 / 2 — **better** |
| Focus rings | 42% copper, under 3:1 on light chrome | solid, ≥3:1 all themes — **better** |
| Menus / palette semantics | no popup state, no focus management | popup state, keyboard focus, modal combobox — **better** |
| Discoverability for mouse & screen-reader users | every action exposed | most edit actions hidden behind a mode — **worse** |
| Status announcements | autosave/save state on screen | only "— Edited" subtitle — **worse** |

## Fix plan (executed next)

1. **Remove the Read/Edit gate entirely.** Every editable format opens editable with its tools
   visible, as in 0.1.111: Markdown/HTML/Word format bar always shown; image and PDF tools back in
   view. Keep the new compact floating bar and menu-bar commands.
2. Restore the always-visible **Source** toggle for Markdown/HTML.
3. Restore visible **save state + autosave** in the document area (stats pill → status pill:
   words · Saved/Edited · autosave), keeping ⌘S.
4. Keep the accessibility gains above.
