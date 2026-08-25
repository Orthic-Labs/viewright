// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createEmptyDocument } from "@eigenpal/docx-editor-core";
import type { EditorView } from "prosemirror-view";
import { HiddenProseMirror } from "../../../vendor/docx-editor/packages/react/src/components/DocxEditor/HiddenProseMirror";

describe("vendored HiddenProseMirror lifecycle", () => {
  afterEach(cleanup);

  it("destroys the same live EditorView exactly once on unmount", async () => {
    const ready: EditorView[] = [];
    const onEditorViewDestroy = vi.fn();
    const view = render(
      <HiddenProseMirror
        document={createEmptyDocument()}
        onEditorViewReady={(editorView) => ready.push(editorView)}
        onEditorViewDestroy={onEditorViewDestroy}
      />,
    );

    await waitFor(() => expect(ready).toHaveLength(1));
    const editorView = ready[0];
    expect(editorView.isDestroyed).toBe(false);
    expect(editorView.dom.isConnected).toBe(true);

    view.unmount();
    view.unmount();

    expect(onEditorViewDestroy).toHaveBeenCalledTimes(1);
    expect(editorView.isDestroyed).toBe(true);
    expect(() => editorView.dispatch(editorView.state.tr.insertText("late"))).not.toThrow();
  });
});
