import type { EditorView } from "@codemirror/view";

/**
 * Scroll a document position to vertical center, reliably.
 *
 * CodeMirror's own scroll (`EditorView.scrollIntoView` effect AND the `scrollIntoView` transaction
 * flag) does not move the editor in this app — find/inspect set the selection but the view stays put.
 * This drives `scrollDOM.scrollTop` directly, which always works. The wrinkle is that line heights for
 * not-yet-rendered lines are ESTIMATED, so the first scroll only lands approximately; once the target
 * region renders with real heights we recompute and correct, converging within a few measure passes.
 */
export function scrollPosIntoView(view: EditorView, pos: number): void {
  const target = Math.max(0, Math.min(pos, view.state.doc.length));
  let tries = 0;
  const apply = () => {
    const sc = view.scrollDOM;
    const block = view.lineBlockAt(target);
    const margin = Math.max(0, (sc.clientHeight - block.height) / 2);
    const want = Math.max(0, Math.min(block.top - margin, sc.scrollHeight - sc.clientHeight));
    if (Math.abs(sc.scrollTop - want) > 2 && tries++ < 5) {
      sc.scrollTop = want;
      // Re-measure: real heights replace estimates for the lines we just scrolled into, so the next
      // pass lands precisely. Bounded so a degenerate layout can't loop forever.
      view.requestMeasure({ read: () => undefined, write: apply });
    }
  };
  view.requestMeasure({ read: () => undefined, write: apply });
}
