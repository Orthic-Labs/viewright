// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { MarkdownDocumentCore } from "../core/MarkdownDocumentCore";
import { ProtectedBlockHost } from "./ProtectedBlockHost";

afterEach(() => cleanup());

describe("ProtectedBlockHost", () => {
  it("returns null for kinds without a shell", () => {
    const core = MarkdownDocumentCore.create({
      documentId: "t",
      initialLogicalSource: "[^1]: footnote",
    });
    const { container } = render(
      <ProtectedBlockHost core={core} kind="footnote-def" range={{ from: 0, to: 14 }} />,
    );
    expect(container.innerHTML).toBe("");
  });
});
