import { describe, expect, it, vi } from "vitest";
import { createSettingsBackend, type SettingsBackendDeps } from "./settingsBackend";

function deps(overrides: Partial<SettingsBackendDeps> = {}): SettingsBackendDeps {
  return {
    read: vi.fn(async () => ({ raw: '{"a":1}', revision: 7 })),
    write: vi.fn(async (raw: string) => ({ raw, revision: 8 })),
    parse: (raw: string) => ({ ...JSON.parse(raw), parsed: true }),
    readCache: () => null,
    writeCache: vi.fn(),
    ...overrides,
  };
}

describe("settings backend", () => {
  it("adopts the stored document and its revision without writing", async () => {
    const d = deps();
    const snapshot = await createSettingsBackend(d).load();
    expect(d.write).not.toHaveBeenCalled();
    expect(snapshot.revision).toBe(7);
    expect(snapshot.values).toMatchObject({ a: 1, parsed: true });
  });

  it("seeds an empty store from the boot cache with a revision-checked replace", async () => {
    const d = deps({
      read: vi.fn(async () => ({ raw: null, revision: 0 })),
      readCache: () => '{"a":1}',
    });
    const snapshot = await createSettingsBackend(d).load();
    expect(d.write).toHaveBeenCalledWith('{"a":1,"parsed":true}', { expectedRevision: 0, merge: false });
    expect(snapshot.revision).toBe(8);
  });

  it("maps a stale expectedRevision to revision_conflict", async () => {
    const conflict = Object.assign(new Error("stale"), { code: "write_conflict" });
    const d = deps({
      write: vi.fn(async () => {
        throw conflict;
      }),
    });
    await expect(createSettingsBackend(d).patch({ b: 2 }, 7)).rejects.toMatchObject({
      code: "revision_conflict",
    });
  });
});
