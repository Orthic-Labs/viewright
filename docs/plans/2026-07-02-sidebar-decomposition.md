> Historical (2026-07-02). Current state: docs/FEATURES.md.

# Plan: Decompose Sidebar.tsx (1280 LOC)

**Goal:** Split the 1280-LOC Sidebar into a thin shell composing focused sub-components, each <300 LOC, with clear data ownership.

**Architecture:** Sidebar.tsx becomes a layout shell (~150 LOC) that composes 4-5 sibling modules. Each sub-component owns its own data slice (tabs / recents / filter / nav sections) and receives only what it needs from the parent. Shared state stays at the shell level; ephemeral UI state stays local to each sub-component.

**Visual plan:**

```
Before:
  Sidebar.tsx (1280 LOC, monolithic)
  - Layout shell
  - Tab list (render + interact)
  - Recent files (list + navigate)
  - Filter input (search state + matches)
  - Nav sections (sections, items)
  - Selection state (active tab, filter input)
  - Effects (focus, resize, scroll restoration)

After:
  Sidebar.tsx (150 LOC, shell)
    imports 4 focused sub-components
    owns: selectedTab, global filter input
    wires: callbacks (selectTab, openRecent, etc.)
    |
    +-- SidebarTabsList.tsx (260 LOC)
    |   - active tab rendering
    |   - tab close/move interactions
    |   - tab action menu (close others, etc.)
    |   - restoreSession integration
    |
    +-- SidebarRecents.tsx (220 LOC)
    |   - recent URLs/files list
    |   - click-to-open
    |   - empty state
    |   - addRecentUrl wiring
    |
    +-- SidebarFilter.tsx (180 LOC)
    |   - filter input
    |   - case sensitivity / whole word toggles
    |   - tab count badge
    |   - keyboard shortcut (Ctrl+F or /)
    |
    +-- SidebarNavSection.tsx (240 LOC)
        - sectioned nav (Library / Recent / etc.)
        - section header (collapsible?)
        - section item rendering
    |
    +-- Sidebar.hooks.ts (140 LOC, optional)
        - useSidebarSelection
        - useSidebarKeyboardNav
        - shared logic that doesn't fit a single sub-component
```

**File map:**

| File | LOC | Responsibility |
|---|---:|---|
| `src/app/Sidebar.tsx` (modified) | ~150 | Layout shell, composes sub-components, owns selection state |
| `src/app/SidebarTabsList.tsx` (new) | ~260 | Tab list rendering + interactions (close, move, menu) |
| `src/app/SidebarRecents.tsx` (new) | ~220 | Recent URLs/files list + open action |
| `src/app/SidebarFilter.tsx` (new) | ~180 | Filter input + toggles + count badge |
| `src/app/SidebarNavSection.tsx` (new) | ~240 | Sectioned nav rendering |
| `src/app/Sidebar.hooks.ts` (new, optional) | ~140 | Shared selection/keyboard hooks |

**Tasks (TDD-style, slice-by-slice):**

### Task 1: Extract SidebarRecents.tsx (smallest, no dependencies on other Sidebar code)
1. **Test:** Write `src/app/SidebarRecents.test.tsx` asserting the recents section renders empty state when `recentUrls` is empty; renders list items when populated; `onOpen` callback fires on click.
2. **Run** `pnpm exec vitest run src/app/SidebarRecents` — fails.
3. **Create** `src/app/SidebarRecents.tsx` with the recents section extracted from Sidebar.tsx. Accept props: `{ recentUrls: RecentUrl[], onOpen: (url: string) => void }`. Move the empty-state JSX, list-item rendering, click handlers.
4. **Run** the test — passes.
5. **Verify** `pnpm exec vitest run src/app/Sidebar` still passes (Sidebar unchanged yet).
6. **Record:** Sidebar still has the inline recents; new component is verified in isolation. Next step is wiring it into Sidebar.

### Task 2: Extract SidebarFilter.tsx
1. **Test:** `src/app/SidebarFilter.test.tsx` — filter input updates onChange, case/whole-word toggles fire callbacks, count badge reflects `matchCount`.
2. **Run** → fails.
3. **Create** `src/app/SidebarFilter.tsx` with `{ value, matchCount, onChange, onToggleCase, onToggleWholeWord }` props. Move the filter input JSX.
4. **Run** → passes.
5. **Record:** Component verified standalone.

### Task 3: Extract SidebarNavSection.tsx
1. **Test:** `src/app/SidebarNavSection.test.tsx` — section header renders title; section items render; onSelect fires.
2. **Run** → fails.
3. **Create** `src/app/SidebarNavSection.tsx` with `{ title: string, items: NavItem[], activeId, onSelect }` props.
4. **Run** → passes.

### Task 4: Extract SidebarTabsList.tsx
1. **Test:** `src/app/SidebarTabsList.test.tsx` — tabs render in order, active tab highlighted, close button fires onClose, move-up/down fires onMove, action menu opens.
2. **Run** → fails.
3. **Create** `src/app/SidebarTabsList.tsx` with `{ tabs: Tab[], activeTabPath, onSelect, onClose, onMove }` props. Move the tab list JSX from Sidebar.tsx including the close-X-on-hover logic (per the collapsed-rail fix from commit aaa9658/c5f0e8b).
4. **Run** → passes.

### Task 5: Wire all sub-components into Sidebar.tsx (the actual split)
1. **Test:** `pnpm exec vitest run src/app/Sidebar.test.tsx` still passes (Sidebar.test.tsx already tests the composed behavior).
2. **Run** → passes (no changes yet).
3. **Refactor** Sidebar.tsx:
   - Remove the inlined recents JSX, replace with `<SidebarRecents recentUrls={...} onOpen={...} />`
   - Same for SidebarFilter, SidebarNavSection, SidebarTabsList
   - Keep Sidebar.tsx focused on: layout, state passed down to sub-components, restoreSession hook wiring
4. **Run** `pnpm exec vitest run src/app/Sidebar` — passes.
5. **Verify** all 4 sub-component tests + Sidebar.test.tsx + the 36 other files that import Sidebar still pass.
6. **Verify** `pnpm exec tsc --noEmit` clean for Sidebar modules.

### Task 6: Extract Sidebar.hooks.ts (only if needed)
1. **Decision:** if shared hooks (e.g., `useSidebarSelection`, `useSidebarKeyboardNav`) emerge across sub-components, extract to `Sidebar.hooks.ts`. If not, skip — don't speculate.
2. **Test:** focused tests for each hook.
3. **Verify** Sidebar.test.tsx + sub-component tests pass.

### Critical files for implementation
- `src/app/Sidebar.tsx` (the file being decomposed)
- `src/app/Sidebar.test.tsx` (existing tests; the integration safety net)
- `src/app/useDocumentTabs.ts` (data source for SidebarTabsList — verify import path)
- `src/state/recentUrls.ts` (data source for SidebarRecents)
- `src/state/tauriBridge.ts` (data source for several actions)