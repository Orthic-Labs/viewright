# TODO

- [ ] Edit `src/app/Sidebar.tsx` to make collapsed rail close (“X”) reliably close the intended tab.
  - Replace hover-driven identity (stale `collapsedClose` state) with a ref-based “source of truth” for the target path at click time.
  - Keep React state only for positioning/visibility.
  - Adjust hide behavior so pointerleave of the rail does not clear the target before click (or use a short timeout / narrower hit-test region).
- [x] Validate TypeScript build/tests (run `pnpm test` or `pnpm build` depending on what exists).


