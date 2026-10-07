// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useBlockDrafts, useOptionalBlockDrafts } from "./BlockDraftContext";

describe("BlockDraftProvider", () => {
  it("throws when the hook is used without a provider", () => {
    expect(() => renderHook(() => useBlockDrafts())).toThrow(
      "useBlockDrafts must be used within BlockDraftProvider",
    );
  });

  it("lets optional consumers render outside provider", () => {
    const { result } = renderHook(() => useOptionalBlockDrafts());
    expect(result.current).toBeNull();
  });
});
