import { describe, expect, it, vi } from "vitest";
import { createSettingsBackend, type SettingsBackendDeps } from "./settingsBackend";

function deps(overrides: Partial<SettingsBackendDeps> = {}): SettingsBackendDeps {
  return {
    read: vi.fn(async () => ({ raw: '{"a":1}', revision: 7 })),
    write: vi.fn(async (raw: string) => ({ raw, revision: 8 })),
    migrate: (raw: string) => ({ ...JSON.parse(raw), marker: true }),
    migrateStored: (raw: string) => {
      const doc = JSON.parse(raw) as Record<string, unknown>;
      return doc.marker === true ? null : JSON.stringify({ ...doc, marker: true });
    },
    readCache: () => null,
    writeCache: vi.fn(),
    ...overrides,
  };
}

describe("settings backend migration markers", () => {
  it("persists the migrated stored document through a revision-checked replace", async () => {
    const d = deps();
    const backend = createSettingsBackend(d);
    const snapshot = await backend.load();
    expect(d.write).toHaveBeenCalledTimes(1);
    expect(d.write).toHaveBeenCalledWith('{"a":1,"marker":true}', {
      expectedRevision: 7,
      merge: false,
    });
    expect(snapshot.revision).toBe(8);
    expect(snapshot.values).toMatchObject({ a: 1, marker: true });
  });

  it("writes nothing when the stored document is already migrated", async () => {
    const d = deps({ read: vi.fn(async () => ({ raw: '{"a":1,"marker":true}', revision: 3 })) });
    const backend = createSettingsBackend(d);
    expect((await backend.load()).revision).toBe(3);
    expect(d.write).not.toHaveBeenCalled();
  });

  it("leaves the document as read when another writer won the revision", async () => {
    const conflict = Object.assign(new Error("stale"), { code: "write_conflict" });
    const d = deps({
      write: vi.fn(async () => {
        throw conflict;
      }),
    });
    const backend = createSettingsBackend(d);
    const snapshot = await backend.load();
    expect(snapshot.revision).toBe(7);
    expect(snapshot.values).toMatchObject({ a: 1, marker: true });
  });

  it("keeps migrated values and retries next load when the marker write fails", async () => {
    const report = vi.fn();
    const write = vi.fn(async () => {
      throw new Error("disk full");
    });
    const backend = createSettingsBackend(deps({ write, reportMarkerWriteFailure: report }));
    const snapshot = await backend.load();
    expect(snapshot.values).toMatchObject({ a: 1, marker: true });
    expect(report).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledTimes(1);
    await backend.load();
    expect(write).toHaveBeenCalledTimes(2);
    // The same failure is reported once, not on every retry.
    expect(report).toHaveBeenCalledTimes(1);
    await expect(backend.patch({ b: 2 }, 7)).rejects.toThrow("disk full");
  });

  it("reports a different marker write failure again", async () => {
    const report = vi.fn();
    let n = 0;
    const write = vi.fn(async () => {
      n += 1;
      throw new Error(n === 1 ? "disk full" : "read-only folder");
    });
    const backend = createSettingsBackend(deps({ write, reportMarkerWriteFailure: report }));
    await backend.load();
    await backend.load();
    await backend.load();
    expect(report).toHaveBeenCalledTimes(2);
  });
});
