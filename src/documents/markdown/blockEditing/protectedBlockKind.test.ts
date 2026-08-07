import { describe, expect, it, beforeEach } from "vitest";
import {
  registerProtectedBlock,
  getProtectedBlockRegistration,
  listProtectedBlocks,
  clearProtectedBlocks,
} from "./protectedBlockKind";

describe("protectedBlockKind registry", () => {
  beforeEach(() => clearProtectedBlocks());

  it("returns null for an unregistered kind", () => {
    expect(getProtectedBlockRegistration("code")).toBeNull();
  });

  it("registers and retrieves a kind", () => {
    registerProtectedBlock({
      kind: "code",
      displayName: "Code",
      isDirect: true,
      sourceSyntax: { kind: "fence", language: "ts" },
    });
    const reg = getProtectedBlockRegistration("code");
    expect(reg?.displayName).toBe("Code");
  });

  it("replaces an existing registration on re-register", () => {
    registerProtectedBlock({
      kind: "code",
      displayName: "Code",
      isDirect: true,
      sourceSyntax: { kind: "fence", language: "ts" },
    });
    registerProtectedBlock({
      kind: "code",
      displayName: "Source",
      isDirect: true,
      sourceSyntax: { kind: "fence", language: "ts" },
    });
    expect(getProtectedBlockRegistration("code")?.displayName).toBe("Source");
  });

  it("listProtectedBlocks returns sorted entries", () => {
    registerProtectedBlock({
      kind: "table",
      displayName: "Table",
      isDirect: false,
      sourceSyntax: { kind: "fence" },
    });
    registerProtectedBlock({
      kind: "code",
      displayName: "Code",
      isDirect: true,
      sourceSyntax: { kind: "fence" },
    });
    const names = listProtectedBlocks().map((r) => r.displayName);
    expect(names).toEqual(["Code", "Table"]);
  });

  it("clearProtectedBlocks drops every registration", () => {
    registerProtectedBlock({
      kind: "code",
      displayName: "Code",
      isDirect: true,
      sourceSyntax: { kind: "fence" },
    });
    clearProtectedBlocks();
    expect(listProtectedBlocks()).toHaveLength(0);
  });
});
