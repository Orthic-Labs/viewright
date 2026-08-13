// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BlockDraftProvider } from "../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../app/blockDrafts";
import { HtmlSafeBlockEditor } from "./HtmlSafeBlockEditor";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

afterEach(cleanup);

const identity = { documentPath: "D:\\site\\index.html", pagePath: "D:\\site\\index.html" };
const geometry = { left: 0, top: 0, width: 320, height: 120 };

function setup(
  commit = vi.fn(() => ({ ok: true }) as const),
  originalText = "Hello",
  blockKind = "html:p",
) {
  const registry = createBlockDraftRegistry();
  const started = registry.begin({
    identity,
    blockKind,
    originalRevision: "r1",
    sourceRange: { start: 0, end: 11 },
    sourceChecksum: "c1",
    originalText,
    commit,
    discard: () => {},
  });
  const onClose = vi.fn();
  render(
    <BlockDraftProvider registry={registry}>
      <HtmlSafeBlockEditor
        identity={identity}
        snapshot={started.snapshot}
        geometry={geometry}
        onClose={onClose}
      />
    </BlockDraftProvider>,
  );
  return { registry, commit, onClose };
}

describe("HtmlSafeBlockEditor", () => {
  it("keeps local editor Cancel at zero source callbacks", async () => {
    const { commit, onClose } = setup();
    expect(document.querySelector(".ProseMirror[contenteditable='true']")).toBeInTheDocument();
    expect(commit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(commit).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("Done performs one registry-owned callback", async () => {
    const { commit, onClose } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await vi.waitFor(() => expect(commit).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps editor open when Done is stale", async () => {
    const { onClose } = setup(
      vi.fn(() => ({ ok: false as const, kind: "stale" as const, reason: "Changed elsewhere" })),
    );
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Changed elsewhere");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("uses sanitized ProseMirror content for formatted links and images", async () => {
    const commit = vi.fn(() => ({ ok: true }) as const);
    setup(
      commit,
      `<p><strong>Bold</strong> <a href="https://example.com">Link</a><img src="data:image/png;base64,AA==" alt="pixel"></p><script>window.__unsafe = true</script>`,
      "html:div",
    );
    expect(document.querySelector(".ProseMirror strong")).toHaveTextContent("Bold");
    expect(document.querySelector(".ProseMirror a")).toHaveAttribute("href", "https://example.com");
    expect(document.querySelector(".ProseMirror img")).toHaveAttribute("alt", "pixel");
    expect(document.querySelector(".ProseMirror script")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await vi.waitFor(() => expect(commit).toHaveBeenCalledTimes(1));
    expect(commit.mock.calls[0]?.[0].currentText).not.toContain("script");
  });
});
