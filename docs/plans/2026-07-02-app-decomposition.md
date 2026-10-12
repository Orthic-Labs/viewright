> Historical (2026-07-02). Current state: docs/FEATURES.md.

# Plan: Decompose App.tsx (856 LOC)

**Goal:** Split the 856-LOC App.tsx into a thin shell + provider + router-table + lifecycle + shortcuts modules, each <300 LOC.

**Architecture:** App.tsx becomes a layout shell (~120 LOC) that mounts providers (AppProvider), mounts the document router (DocumentRouterTable via the existing LiveDocumentRouter), mounts chrome (Sidebar, Toolbar, DocActionBar, CommandPalette, ToastViewport, modal dialogs), and wires lifecycle effects. Each concern is a focused module with a single responsibility.

**Visual plan:**

```
Before:
  App.tsx (856 LOC, monolithic)
  - Top-level state (useLibrary, useViewState, useDocumentTabs,
    useDocuments, useSearchController, useCommandPalette, useSettings,
    useReadyShow)
  - DocumentRouter + LiveDocumentRouter wrapper
  - Keyboard shortcut hook
  - Settings panel + tabs
  - Modal dialogs (QuitConfirm, CloseConfirm, HtmlCloseConfirm,
    ConflictReload, EmptyState, OpenUrlDialog, AppErrorNotice)
  - Lifecycle (cleanup, ready-show, file watcher)
  - DocActionBar (DocumentBottomBar, DocumentMenus, DocumentModeControls)

After:
  App.tsx (120 LOC, shell)
    mounts:
    +-- AppProvider.tsx (200 LOC)
    |   - composes all hooks: useLibrary, useViewState, useDocumentTabs,
    |     useDocuments, useSearchController, useCommandPalette, useSettings,
    |     useReadyShow
    |   - exports the composed state + actions via context
    |
    +-- AppShortcuts.tsx (130 LOC)
    |   - useGlobalShortcuts wired to the context
    |
    +-- DocumentRouterTable.tsx (180 LOC)
    |   - LiveDocumentRouter
    |   - DocumentRouter with all format-specific renderers
    |
    +-- AppLifecycle.tsx (110 LOC)
    |   - ready-show effect
    |   - file watcher mount/unmount
    |   - session restore
    |
    +-- AppChrome.tsx (160 LOC)
        - Toolbar, DocActionBar, CommandPalette, ToastViewport
        - SettingsPanel trigger
    |
    +-- AppDialogs.tsx (140 LOC)
        - QuitConfirm, CloseConfirm, HtmlCloseConfirm, ConflictReload,
          EmptyState, OpenUrlDialog, AppErrorNotice
        - mountAll pattern (every dialog once, hidden by default)
```

**File map:**

| File | LOC | Responsibility |
|---|---:|---|
| `src/app/App.tsx` (modified) | ~120 | Composition shell only |
| `src/app/AppProvider.tsx` (new) | ~200 | Top-level hooks composition + context |
| `src/app/AppShortcuts.tsx` (new) | ~130 | Global keyboard shortcut wiring |
| `src/app/DocumentRouterTable.tsx` (new) | ~180 | DocumentRouter + LiveDocumentRouter |
| `src/app/AppLifecycle.tsx` (new) | ~110 | Mount/unmount effects |
| `src/app/AppChrome.tsx` (new) | ~160 | Toolbar, DocActionBar, etc. |
| `src/app/AppDialogs.tsx` (new) | ~140 | Modal dialogs collection |

**Tasks (TDD-style, slice-by-slice):**

### Task 1: Create AppProvider.tsx (extract hook composition)
1. **Test:** `src/app/AppProvider.test.tsx` — renders children, exposes context value (mock consumers can read it).
2. **Run** → fails.
3. **Create** `src/app/AppProvider.tsx` with all the `useXxx()` hook calls extracted. Export `AppContext` and `useAppContext()` helper.
4. **Run** → passes.
5. **Verify** App.tsx still imports + uses these hooks directly (no behavioral change yet — just code movement).

### Task 2: Extract AppShortcuts.tsx
1. **Test:** `src/app/AppShortcuts.test.tsx` — renders nothing visible; mount fires shortcut hooks.
2. **Run** → fails.
3. **Create** `src/app/AppShortcuts.tsx` calling `useGlobalShortcuts(...)`. Returns null.
4. **Run** → passes.

### Task 3: Extract DocumentRouterTable.tsx
1. **Test:** `src/app/DocumentRouterTable.test.tsx` — renders empty state, renders DocumentRouter when given a doc.
2. **Run** → fails.
3. **Create** `src/app/DocumentRouterTable.tsx` with the existing `LiveDocumentRouter` + `DocumentRouter` JSX extracted.
4. **Run** → passes.

### Task 4: Extract AppLifecycle.tsx
1. **Test:** `src/app/AppLifecycle.test.tsx` — calls `useReadyShow()`, mounts file watcher.
2. **Run** → fails.
3. **Create** `src/app/AppLifecycle.tsx` with the ready-show effect + file watcher + restoreSession effects.
4. **Run** → passes.

### Task 5: Extract AppChrome.tsx (Toolbar + DocActionBar + CommandPalette + ToastViewport + SettingsPanel trigger)
1. **Test:** `src/app/AppChrome.test.tsx` — renders all chrome components.
2. **Run** → fails.
3. **Create** `src/app/AppChrome.tsx` rendering the chrome components in their relative positions.
4. **Run** → passes.

### Task 6: Extract AppDialogs.tsx
1. **Test:** `src/app/AppDialogs.test.tsx` — renders all dialogs (each initially hidden, controlled by props).
2. **Run** → fails.
3. **Create** `src/app/AppDialogs.tsx` with all modal dialogs.
4. **Run** → passes.

### Task 7: Wire App.tsx to use the new modules (the actual split)
1. **Refactor** App.tsx to mount only: `<AppProvider>` → `<AppShortcuts>` → `<AppLifecycle>` → chrome + router + dialogs.
2. **Run** `pnpm exec vitest run src/app/App` — passes.
3. **Verify** all integration tests pass (especially App.test.tsx which exercises the full shell).
4. **Verify** `pnpm exec tsc --noEmit` clean.

### Critical files for implementation
- `src/app/App.tsx` (the file being decomposed)
- `src/app/App.test.tsx` (37-test integration suite — the safety net)
- `src/app/useGlobalShortcuts.ts` (extracted hook consumer)
- `src/documents/DocumentRouter.tsx` (router target)
- `src/documents/LiveDocumentRouter.tsx` (existing pattern for keeping keystroke re-renders out of active editor)