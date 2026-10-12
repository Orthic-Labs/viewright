> Historical (2026-08-23). Current state: docs/FEATURES.md.

# ViewRight macOS Markdown File-Association Contract

**Status:** platform-integration corrective authority  
**Date:** 2026-08-22  
**Repository:** `bogusyogi/viewright`  
**Applies to:** macOS LaunchServices, `.md` / `.markdown` default-handler behavior, Typora coexistence, ViewRight bundle declarations  
**Does not alter:** Markdown editor architecture, source fidelity, Windows file associations

---

# 0. Problem

Observed behavior:

```text
ViewRight is used as the Markdown opener
→ Typora is installed
→ .md files begin opening in Typora

user chooses ViewRight through "Always Open With"
→ Finder may still show/use Typora as the general Markdown default
```

This is not necessarily evidence that Typora is secretly rewriting a user preference.

The primary macOS mechanism is:

```text
file
→ Uniform Type Identifier (UTI / UTType)
→ LaunchServices preferred handler for that content type
```

A `.md` extension may resolve to different Markdown UTIs depending on the type declarations currently registered on the machine.

Apple's canonical Markdown type is:

```text
UTType.markdown
identifier = net.daringfireball.markdown
```

Typora also registers/supports its own Markdown identifier:

```text
io.typora.markdown
```

If installing Typora changes the effective type resolution of `.md` from:

```text
net.daringfireball.markdown
```

to:

```text
io.typora.markdown
```

then a handler preference stored for the first type does not automatically imply a preference for the second type.

That can look exactly like an application "stealing" an extension association.

---

# 1. Important correction: supporting Typora's UTI is not the same as owning it

Current ViewRight configuration contains:

```json
{
  "ext": ["md", "mdx", "markdown"],
  "contentTypes": [
    "net.daringfireball.markdown",
    "io.typora.markdown"
  ],
  "name": "ViewRight Markdown Document",
  "role": "Editor"
}
```

The generated/source `Info.plist` likewise contains a Markdown UTI document-type record with:

```text
LSItemContentTypes
  net.daringfireball.markdown
  io.typora.markdown

CFBundleTypeRole
  Editor

LSHandlerRank
  Default
```

This is a **support declaration**:

```text
ViewRight can open these content types
```

It is not an exported ownership declaration.

Ownership/custom type definition would instead involve mechanisms such as:

```text
UTExportedTypeDeclarations
```

ViewRight must **not** export or redefine `io.typora.markdown`.

However, retaining `io.typora.markdown` in `LSItemContentTypes` is useful compatibility behavior:

```text
if macOS resolves a .md as io.typora.markdown
→ ViewRight remains an eligible editor for that UTI
```

Therefore:

> **Do not remove `io.typora.markdown` from ViewRight merely because the identifier belongs to Typora.**

The prior suggestion to remove it was too aggressive and could make coexistence worse.

---

# 2. Current ViewRight bundle state

Current source declarations already do several things correctly.

## `src-tauri/tauri.conf.json`

Markdown association:

```text
extensions:
  md
  mdx
  markdown

content types:
  net.daringfireball.markdown
  io.typora.markdown

role:
  Editor
```

## `src-tauri/Info.plist`

ViewRight intentionally separates:

```text
extension-based document record
```

from:

```text
UTI-based document record
```

and currently gives both:

```text
LSHandlerRank = Default
```

This is preferable to trying to win association priority by declaring:

```text
LSHandlerRank = Owner
```

for a standard format ViewRight does not own.

ViewRight should remain a well-behaved alternate/default-capable Markdown editor and let an explicit user preference determine the default.

---

# 3. Why "Always Open With" and "Change All" are different

macOS has both file-specific and content-type-level association behavior.

## File-specific preference

Finder's "Always Open With" path can create a per-file override, represented on some macOS versions by:

```text
com.apple.LaunchServices.OpenWith
```

extended metadata.

Conceptually:

```text
this exact file
→ open with ViewRight
```

That does not necessarily establish ViewRight as the preferred app for every file that resolves to the same or a later-different UTI.

## Content-type preference

Finder:

```text
Get Info
→ Open with
→ ViewRight
→ Change All…
```

sets the preferred application for items of that document/content type.

Therefore the manual diagnostic/fix path is:

```text
Cmd+I
→ Open with ViewRight
→ Change All
```

not merely:

```text
right-click
→ Always Open With
```

---

# 4. The robust ViewRight product fix

ViewRight should not silently fight other apps at install or launch time.

It should expose an explicit user-approved command:

```text
Make ViewRight Default for Markdown
```

This is preferable to relying solely on Finder because the application can deliberately cover the relevant Markdown content types.

## 4.1 User consent rule

Never:

```text
set ViewRight as default automatically on launch
reassert the default after every update
reset another app's preference silently
use LSHandlerRank=Owner to win by priority
```

Only change defaults after an explicit user action.

## 4.2 Use public macOS APIs

Current AppKit provides `NSWorkspace` APIs for setting the default application for:

```text
a specific file
a specific UTType/content type
the content type of a specified file
```

Implement the ViewRight command through a small macOS-native/Tauri boundary using the current public API supported by ViewRight's minimum macOS version.

Do not build a LaunchServices database hack as the primary product mechanism.

## 4.3 Types the command must cover

When the user chooses:

```text
Make ViewRight Default for Markdown
```

set ViewRight as default for at least:

```text
net.daringfireball.markdown
```

and, when registered/resolvable:

```text
io.typora.markdown
```

Also resolve the machine's **current** type for `.md` and set the handler for that type if it differs.

Conceptually:

```text
canonical = net.daringfireball.markdown
compatibility = io.typora.markdown
currentResolvedType = UTType currently selected for extension "md"

for each distinct valid type:
    request ViewRight as preferred editor
```

If the modern API requires user consent, allow macOS to present that consent.

Do not suppress it.

## 4.4 Verify, do not merely request

After the operation:

```text
query current preferred handler for the relevant type(s)
```

or verify by equivalent supported means.

UI result:

```text
Markdown default: ViewRight
```

or:

```text
Could not make ViewRight the default for io.typora.markdown.
macOS still reports Typora as preferred.
```

Do not show success merely because the setter returned without a synchronous exception.

---

# 5. Diagnostics ViewRight should expose

Add a small diagnostics surface, developer diagnostics command, or test helper capable of reporting:

```text
.md resolved content type
canonical Markdown handler
Typora Markdown-UTI handler, if registered
ViewRight bundle registration
```

Useful output:

```text
Markdown association diagnostics

.md resolved type:
  io.typora.markdown

net.daringfireball.markdown preferred handler:
  app.viewright

io.typora.markdown preferred handler:
  abnerworks.Typora

ViewRight supports:
  net.daringfireball.markdown
  io.typora.markdown
```

This immediately explains why a user's explicit preference appears to have vanished.

Do not expose or log private document paths unnecessarily.

---

# 6. Command-line diagnosis during development

For a real `.md` fixture:

```bash
mdls -name kMDItemContentType -name kMDItemContentTypeTree "/path/to/file.md"
```

This answers:

```text
what content type does macOS currently think this file is?
```

Inspect ViewRight's installed declarations:

```bash
plutil -p /Applications/ViewRight.app/Contents/Info.plist
```

Inspect Typora when installed:

```bash
plutil -p /Applications/Typora.app/Contents/Info.plist
```

Specifically inspect:

```text
CFBundleDocumentTypes
LSItemContentTypes
LSHandlerRank
UTExportedTypeDeclarations
UTImportedTypeDeclarations
```

The important distinction is:

```text
LSItemContentTypes
→ app claims it can handle the type

UTExportedTypeDeclarations
→ app defines/exports a type identifier
```

---

# 7. Per-file override diagnosis

When one specific file behaves differently from newly created `.md` files:

```bash
xattr -p com.apple.LaunchServices.OpenWith "/path/to/file.md"
```

may reveal a file-specific application override.

For diagnostic cleanup of a test fixture:

```bash
xattr -d com.apple.LaunchServices.OpenWith "/path/to/file.md"
```

then retest the global/content-type association.

This must not be built into ViewRight as an automatic behavior.

ViewRight should never delete arbitrary user file metadata without an explicit diagnostic/user action.

---

# 8. LaunchServices database rebuild is last resort only

A LaunchServices database reset is a troubleshooting action, not a ViewRight product feature.

Only use it manually when evidence shows the local LaunchServices database is stale/corrupt after correct app declarations and explicit default selection.

Do not:

```text
run lsregister -kill automatically
kill Finder automatically
reset LaunchServices from the installer
```

Such operations affect unrelated applications and user preferences.

---

# 9. `.mdx` should be separated from ordinary Markdown

Current ViewRight Markdown association groups:

```text
md
markdown
mdx
```

while its UTI list is Markdown/Typora-specific.

MDX is a distinct format in ViewRight with a distinct runtime/security architecture.

Clean this up while touching associations.

Preferred direction:

```text
.md / .markdown
→ canonical Markdown association
→ net.daringfireball.markdown
→ io.typora.markdown compatibility support

.mdx
→ separate ViewRight MDX document association
```

For MDX, verify whether a stable ecosystem UTI exists.

If no stable standard UTI is suitable, define a ViewRight-owned exported type, e.g. conceptually:

```text
app.viewright.mdx
conformsTo:
  public.utf8-plain-text
```

with extension:

```text
mdx
```

Do not claim `io.typora.markdown` as the MDX type.

Do not invent a custom MDX UTI before checking current ecosystem practice and Tauri's current `exportedType` support.

---

# 10. Exact implementation ticket

## MAC-ASSOC-1 — bundle declaration cleanup

Inspect:

```text
src-tauri/tauri.conf.json
src-tauri/Info.plist
generated ViewRight.app/Contents/Info.plist
```

Required Markdown declaration:

```text
extensions:
  md
  markdown

supported UTIs:
  net.daringfireball.markdown
  io.typora.markdown

role:
  Editor

rank:
  Default
```

Important:

```text
KEEP io.typora.markdown as a supported compatibility UTI
DO NOT export/own io.typora.markdown
DO NOT set rank Owner
```

Separate MDX.

Add an inspection regression that verifies the built plist, not only the source config.

Suggested commit:

```text
fix(mac): make Markdown file associations standards-correct
```

## MAC-ASSOC-2 — explicit default-handler action

Add:

```text
Make ViewRight Default for Markdown
```

to an appropriate Settings/File-association surface.

On macOS only:

```text
explicit user click
→ use public NSWorkspace default-application API
→ set canonical Markdown type
→ set current-resolved .md type
→ set io.typora.markdown if registered
→ verify result
→ report partial failure accurately
```

Windows behavior remains separate and unchanged.

Suggested commit:

```text
feat(mac): let users explicitly set Markdown default
```

## MAC-ASSOC-3 — diagnostic acceptance

Add a macOS integration/manual QA path recording:

```text
resolved UTI
preferred handler
ViewRight support declarations
Typora support/export declarations
```

Suggested commit:

```text
test(mac): lock Markdown default-handler coexistence
```

---

# 11. Required native test matrix

Use an installed ViewRight build.

## A. ViewRight only

1. Ensure Typora is absent.
2. Install ViewRight.
3. Create a new `fresh-a.md`.
4. Record:

```bash
mdls -name kMDItemContentType fresh-a.md
```

5. Use `Make ViewRight Default for Markdown`.
6. Double-click `fresh-a.md`.
7. Verify ViewRight opens.

## B. Install Typora afterward

1. Install Typora.
2. Launch it once if required for registration.
3. Create `fresh-b.md`.
4. Record UTI for both old and new files.
5. Record the preferred handler for:
   - canonical Markdown;
   - Typora Markdown UTI if present.
6. Double-click both files.

If `.md` now resolves as:

```text
io.typora.markdown
```

the mechanism is confirmed.

## C. Explicitly choose ViewRight after Typora exists

Use ViewRight's explicit default action.

Then verify:

```text
net.daringfireball.markdown → ViewRight
io.typora.markdown → ViewRight, if that UTI is the current resolver
new .md → ViewRight
existing .md → ViewRight unless it has a deliberate per-file override
```

Quit/relaunch both apps and retest.

## D. Reinstall/update Typora

After ViewRight has been explicitly set for all relevant types:

```text
update/reinstall Typora
→ re-run mdls
→ re-check preferred handlers
→ double-click new and existing .md
```

If Typora becomes preferred again despite an explicit handler for the **same resolved UTI**, inspect Typora's installed registration and record exactly what changed.

Only then investigate whether Typora is actively resetting defaults.

## E. Update ViewRight

Upgrade ViewRight in place.

Verify:

```text
bundle registration remains valid
explicit default survives ViewRight update
ViewRight does not silently reassert itself if user later chose another app
```

---

# 12. Interpretation rules

## Case 1

```text
before Typora:
.md → net.daringfireball.markdown
handler → ViewRight

after Typora:
.md → io.typora.markdown
handler → Typora
```

Conclusion:

```text
type-resolution changed
preference was for another content type
no evidence yet of malicious preference rewriting
```

## Case 2

```text
.md → io.typora.markdown
ViewRight explicitly set as handler for io.typora.markdown
install/update Typora
handler becomes Typora
```

Conclusion:

```text
actual handler preference changed for the same UTI
```

Now inspect Typora behavior/registration more deeply.

## Case 3

```text
new .md files open ViewRight
one old file opens Typora
```

Conclusion:

```text
likely per-file override/xattr
```

Inspect that file before changing application-level registration.

---

# 13. Definition of done

```text
ViewRight supports Apple's canonical Markdown UTI.

ViewRight remains eligible when .md resolves to io.typora.markdown.

ViewRight does not export or claim ownership of Typora's UTI.

ViewRight does not use LSHandlerRank=Owner for standard Markdown.

MDX is no longer conflated with ordinary Markdown association.

User has an explicit "Make ViewRight Default for Markdown" action.

That action covers canonical + currently resolved Markdown UTIs.

The action uses public macOS APIs and honors system consent.

The result is verified rather than assumed.

ViewRight never silently steals the default back.

Installing Typora after selecting ViewRight is covered by a repeatable native test.

Per-file overrides are distinguished from content-type defaults.

LaunchServices reset remains manual last-resort troubleshooting only.
```

---

# 14. Final principle

The correct response to aggressive or conflicting file-type registration is not for ViewRight to become more aggressive.

It is to be precise:

```text
declare every Markdown UTI ViewRight genuinely supports
do not export types ViewRight does not own
let the user explicitly choose the default
apply that preference to the content types macOS actually resolves
verify what LaunchServices now believes
```

That preserves user choice even in an ecosystem where installing another application can change UTI resolution.
