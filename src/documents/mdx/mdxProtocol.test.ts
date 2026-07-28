// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { describe, expect, it, vi } from "vitest";
import {
  isMdxCompileError,
  isMdxFindOpen,
  isMdxFindResult,
  isMdxHeightMessage,
  isMdxLinkMessage,
  isMdxRuntimeError,
  MDX_COMPILED,
  MDX_FIND,
  MDX_FIND_RESULT,
  MDX_HEIGHT,
  MDX_LINK,
  MDX_RUNTIME_ERROR,
  MDX_COMPILE_ERROR,
  MDX_PRINT,
  postMdxPrint,
} from "./mdxProtocol";

const SID = "test-session";

describe("mdxProtocol guards", () => {
  it("routes Print into its sandboxed iframe", () => {
    const postMessage = vi.fn();
    postMdxPrint({ contentWindow: { postMessage } } as unknown as HTMLIFrameElement, SID);
    expect(postMessage).toHaveBeenCalledWith({ type: MDX_PRINT, sessionId: SID }, "*");
  });

  it("isMdxLinkMessage accepts a well-formed link message", () => {
    expect(isMdxLinkMessage({ type: MDX_LINK, sessionId: SID, href: "./x.mdx" }, SID)).toBe(true);
  });
  it("isMdxLinkMessage rejects wrong sessionId / missing fields", () => {
    expect(isMdxLinkMessage({ type: MDX_LINK, sessionId: "other", href: "./x" }, SID)).toBe(false);
    expect(isMdxLinkMessage({ type: MDX_LINK, sessionId: SID }, SID)).toBe(false);
    expect(isMdxLinkMessage({ type: "other", sessionId: SID, href: "./x" }, SID)).toBe(false);
    expect(isMdxLinkMessage(null, SID)).toBe(false);
  });

  it("isMdxFindResult requires number-typed requestId/count/activeIndex", () => {
    expect(
      isMdxFindResult(
        { type: MDX_FIND_RESULT, sessionId: SID, requestId: 1, count: 3, activeIndex: 0 },
        SID,
      ),
    ).toBe(true);
    expect(
      isMdxFindResult(
        { type: MDX_FIND_RESULT, sessionId: SID, requestId: "1", count: 3, activeIndex: 0 },
        SID,
      ),
    ).toBe(false);
    expect(
      isMdxFindResult(
        { type: MDX_FIND_RESULT, sessionId: "x", requestId: 1, count: 3, activeIndex: 0 },
        SID,
      ),
    ).toBe(false);
  });

  it("isMdxCompileError requires kind + message strings", () => {
    expect(
      isMdxCompileError(
        { type: MDX_COMPILE_ERROR, sessionId: SID, kind: "syntax", message: "oops" },
        SID,
      ),
    ).toBe(true);
    expect(
      isMdxCompileError(
        { type: MDX_COMPILE_ERROR, sessionId: SID, kind: 1, message: "oops" },
        SID,
      ),
    ).toBe(false);
  });

  it("isMdxRuntimeError requires message string", () => {
    expect(
      isMdxRuntimeError(
        { type: MDX_RUNTIME_ERROR, sessionId: SID, message: "nope" },
        SID,
      ),
    ).toBe(true);
    expect(
      isMdxRuntimeError(
        { type: MDX_RUNTIME_ERROR, sessionId: "x", message: "nope" },
        SID,
      ),
    ).toBe(false);
  });

  it("isMdxHeightMessage requires number height", () => {
    expect(isMdxHeightMessage({ type: MDX_HEIGHT, sessionId: SID, height: 100 }, SID)).toBe(true);
    expect(isMdxHeightMessage({ type: MDX_HEIGHT, sessionId: SID, height: "100" }, SID)).toBe(false);
  });

  it("isMdxFindOpen accepts just type+sessionId", () => {
    expect(isMdxFindOpen({ type: "viewright:mdx-find-open", sessionId: SID }, SID)).toBe(true);
    expect(isMdxFindOpen({ type: "viewright:mdx-find-open", sessionId: "x" }, SID)).toBe(false);
  });

  it("type guards ignore unrelated message types", () => {
    expect(isMdxLinkMessage({ type: MDX_COMPILED, sessionId: SID, code: "x" }, SID)).toBe(false);
    expect(isMdxFindResult({ type: MDX_FIND, sessionId: SID, requestId: 1, query: "x" }, SID)).toBe(false);
  });
});
