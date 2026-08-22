import { describe, expect, it } from "vitest";
import type { MarkdownAssociationStatus, MarkdownUtiHandlerStatus } from "../../state/tauriBridge";
import { allHandlersPreferred, describeHandler } from "./MacFileAssociationsBlock";

function handler(uti: string, preferred: string | null): MarkdownUtiHandlerStatus {
  return {
    uti,
    preferredHandler: preferred,
    viewrightIsPreferred: preferred === "app.viewright",
  };
}

function status(handlers: MarkdownUtiHandlerStatus[]): MarkdownAssociationStatus {
  return {
    mdResolvedUti: "net.daringfireball.markdown",
    handlers,
    viewRightSupports: ["net.daringfireball.markdown", "io.typora.markdown", "app.viewright.mdx"],
    typoraSupport: null,
    typoraExports: null,
  };
}

describe("macOS file-association helpers", () => {
  it("describeHandler names ViewRight only for the ViewRight bundle id", () => {
    expect(describeHandler(handler("net.daringfireball.markdown", "app.viewright"))).toBe(
      "net.daringfireball.markdown → ViewRight",
    );
    expect(describeHandler(handler("io.typora.markdown", "abnerworks.typora"))).toBe(
      "io.typora.markdown → abnerworks.typora",
    );
    expect(describeHandler(handler("app.viewright.mdx", null))).toBe(
      "app.viewright.mdx → no handler",
    );
  });

  it("allHandlersPreferred demands every Markdown target UTI, not just the canonical one", () => {
    expect(allHandlersPreferred(null)).toBe(false);
    expect(allHandlersPreferred(status([]))).toBe(false);
    expect(
      allHandlersPreferred(
        status([
          handler("net.daringfireball.markdown", "app.viewright"),
          handler("io.typora.markdown", "app.viewright"),
          handler("app.viewright.mdx", "app.viewright"),
        ]),
      ),
    ).toBe(true);
    // Markdown success is decoupled from MDX — MDX trailing is fine.
    expect(
      allHandlersPreferred(
        status([
          handler("net.daringfireball.markdown", "app.viewright"),
          handler("io.typora.markdown", "app.viewright"),
          handler("app.viewright.mdx", "abnerworks.typora"),
        ]),
      ),
    ).toBe(true);
    // Typora still owning its own Markdown UTI is exactly the partial state the
    // contract wants surfaced instead of reported as success.
    expect(
      allHandlersPreferred(
        status([
          handler("net.daringfireball.markdown", "app.viewright"),
          handler("io.typora.markdown", "abnerworks.typora"),
          handler("app.viewright.mdx", "app.viewright"),
        ]),
      ),
    ).toBe(false);
  });

  it("allHandlersPreferred respects dynamically resolved .md UTI", () => {
    const dynamic: MarkdownAssociationStatus = {
      mdResolvedUti: "io.typora.markdown",
      handlers: [
        handler("net.daringfireball.markdown", "app.viewright"),
        handler("io.typora.markdown", "app.viewright"),
        handler("app.viewright.mdx", "app.viewright"),
      ],
      viewRightSupports: ["net.daringfireball.markdown", "io.typora.markdown", "app.viewright.mdx"],
      typoraSupport: ["io.typora.markdown"],
      typoraExports: ["io.typora.markdown"],
    };
    expect(allHandlersPreferred(dynamic)).toBe(true);
  });
});
