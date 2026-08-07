// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkdownSafeHtml, MarkdownSafeHtmlContext } from "./MarkdownSafeHtml";

describe("MarkdownSafeHtml", () => {
  it("is default-off & renders only an allowlisted sanitized fragment", () => {
    const raw =
      '<p onclick="alert(1)">ok</p><script>bad()</script><style>p{}</style><img src="https://remote.test/x.png"><svg><path/></svg>';
    const { container, rerender } = render(<MarkdownSafeHtml raw={raw} />);
    expect(container).toBeEmptyDOMElement();
    rerender(
      <MarkdownSafeHtmlContext.Provider value={{ enabled: true, documentPath: "/docs/a.md" }}>
        <MarkdownSafeHtml raw={raw} />
      </MarkdownSafeHtmlContext.Provider>,
    );
    expect(container.querySelector("script, style, svg, img")).toBeNull();
    expect(container.textContent).toContain("ok");
    expect(container.innerHTML).not.toContain("onclick");
  });

  it("keeps relative image paths broker-only until loaded", () => {
    const { container } = render(
      <MarkdownSafeHtmlContext.Provider value={{ enabled: true, documentPath: "/docs/a.md" }}>
        <MarkdownSafeHtml raw={'<img src="assets/x.png">'} />
      </MarkdownSafeHtmlContext.Provider>,
    );
    const image = container.querySelector("img");
    expect(image).toHaveAttribute("data-vr-local-src", "assets/x.png");
    expect(image).not.toHaveAttribute("src");
  });
});
