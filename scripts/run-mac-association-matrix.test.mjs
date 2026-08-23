import { expect, test } from "vitest";
import {
  compareHandlerLists,
  captureScenario,
  defaultsValueArgs,
  handlerRecords,
  markdownHandlerUtis,
  matrixStatus,
  parseArgs,
  preferredHandlers,
  resolvedHandlers,
  validateScenarioEvidence,
} from "./run-mac-association-matrix.mjs";

test("mac association harness defaults to read-only all-stage inspection", () => {
  const parsed = parseArgs(["--output", "/tmp/contract-15.json"]);
  expect(parsed.apply).toBe(false);
  expect(parsed.scenario).toBe("all");
  expect(parsed.register).toEqual([]);
  expect(parsed.unregister).toEqual([]);
});

test("mac association harness requires explicit apply for state mutations", () => {
  expect(() =>
    parseArgs(["--output", "/tmp/contract-15.json", "--register", "/Applications/ViewRight.app"]),
  ).toThrow(/--apply is required/);
  expect(() => parseArgs(["--output", "/tmp/contract-15.json", "--reset"])).toThrow(
    /intentionally unsupported/,
  );
  const parsed = parseArgs([
    "--output",
    "/tmp/contract-15.json",
    "--apply",
    "--restore",
    "/tmp/snapshot.plist",
    "--scenario",
    "C",
  ]);
  expect(parsed.apply).toBe(true);
  expect(parsed.scenario).toBe("C");
});

test("handler query is limited to current canonical and Typora Markdown records", () => {
  const state = {
    json: {
      LSHandlers: [
        { LSHandlerContentType: "public.text", LSHandlerRoleAll: "com.example.Text" },
        { LSHandlerContentType: "net.daringfireball.markdown", LSHandlerRoleAll: "app.viewright" },
        { LSHandlerContentType: "io.typora.markdown", LSHandlerRoleAll: "abnerworks.Typora" },
      ],
    },
  };
  expect(handlerRecords(state)).toHaveLength(2);
  expect(preferredHandlers(state).map((record) => record.preferredHandler)).toEqual([
    "app.viewright",
    "abnerworks.Typora",
  ]);
});

test("handler inspection includes a distinct fixture-resolved UTI", () => {
  expect(markdownHandlerUtis("public.markdown")).toEqual([
    "net.daringfireball.markdown",
    "io.typora.markdown",
    "public.markdown",
  ]);
  const state = {
    json: {
      LSHandlers: [
        { LSHandlerContentType: "public.markdown", LSHandlerRoleEditor: "app.viewright" },
      ],
    },
  };
  expect(preferredHandlers(state, markdownHandlerUtis("public.markdown"))).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ uti: "public.markdown", preferredHandler: "app.viewright" }),
    ]),
  );
});

test("preferred handler follows editor role before all-role fallback", () => {
  const state = {
    json: {
      LSHandlers: [
        {
          LSHandlerContentType: "net.daringfireball.markdown",
          LSHandlerRoleAll: "abnerworks.Typora",
          LSHandlerRoleEditor: "app.viewright",
        },
      ],
    },
  };
  expect(preferredHandlers(state, ["net.daringfireball.markdown"])[0].preferredHandler).toBe(
    "app.viewright",
  );
});

test("public NSWorkspace resolution is authoritative in receipts", () => {
  expect(
    resolvedHandlers([
      {
        uti: "io.typora.markdown",
        path: "/Applications/ViewRight.app",
        bundleId: "app.viewright",
      },
    ]),
  ).toEqual([
    {
      uti: "io.typora.markdown",
      preferredHandler: "app.viewright",
      path: "/Applications/ViewRight.app",
      source: "NSWorkspace",
      error: null,
    },
  ]);
});

test("matrix status reports each native stage without claiming completion", () => {
  const fixture = { exists: true };
  expect(
    matrixStatus("A", { typora: { installed: false }, viewright: { installed: true }, fixture }),
  ).toMatchObject({
    status: "READY_FOR_MANUAL",
  });
  expect(
    matrixStatus("B", { typora: { installed: true }, viewright: { installed: true }, fixture }),
  ).toMatchObject({
    status: "READY_FOR_MANUAL",
  });
  expect(
    matrixStatus("C", { typora: { installed: true }, viewright: { installed: true }, fixture }),
  ).toMatchObject({
    status: "READY_FOR_MANUAL",
  });
  expect(
    matrixStatus("D", { typora: { installed: true }, viewright: { installed: true }, fixture }),
  ).toMatchObject({
    status: "NOT_RUN",
  });
  expect(
    matrixStatus("E", { typora: { installed: true }, viewright: { installed: true }, fixture }),
  ).toMatchObject({
    status: "NOT_RUN",
  });
});

test("restoration comparison proves handler-list equality while ignoring plist key order", () => {
  expect(
    compareHandlerLists(
      [{ LSHandlerContentType: "net.daringfireball.markdown", LSHandlerRoleAll: "app.viewright" }],
      [{ LSHandlerRoleAll: "app.viewright", LSHandlerContentType: "net.daringfireball.markdown" }],
    ),
  ).toBe(true);
  expect(
    compareHandlerLists(
      [{ LSHandlerContentType: "net.daringfireball.markdown", LSHandlerRoleAll: "app.viewright" }],
      [
        {
          LSHandlerContentType: "net.daringfireball.markdown",
          LSHandlerRoleAll: "abnerworks.Typora",
        },
      ],
    ),
  ).toBe(false);
});

test("restore arguments encode nested LaunchServices handlers without plist import", () => {
  expect(
    defaultsValueArgs([
      { LSHandlerContentType: "net.daringfireball.markdown", LSHandlerRoleAll: "app.viewright" },
    ]),
  ).toEqual([
    "-array",
    "-dict",
    "LSHandlerContentType",
    "net.daringfireball.markdown",
    "LSHandlerRoleAll",
    "app.viewright",
  ]);
  expect(defaultsValueArgs("-")).toEqual(["-string", "-"]);
});

test("scenario capture records resolved UTI plus before/after equality proof", () => {
  const state = {
    json: {
      LSHandlers: [
        { LSHandlerContentType: "public.markdown", LSHandlerRoleEditor: "app.viewright" },
      ],
    },
  };
  const captured = captureScenario("C", {
    selectedScenario: "C",
    state,
    afterState: state,
    handlerUtis: markdownHandlerUtis("public.markdown"),
    fixture: { exists: true, contentType: { value: "public.markdown" } },
    fixtureHandler: { fixturePath: "/tmp/fresh.md", path: "/Applications/ViewRight.app" },
    fileOverride: { path: "/tmp/fresh.md", present: false },
    typora: { installed: true },
    viewright: { installed: true },
  });
  expect(captured).toMatchObject({
    status: "READY_FOR_MANUAL",
    selected: true,
    observation: {
      resolvedUti: "public.markdown",
      handlerListsEqual: true,
    },
  });
});

function nativeArtifact(path, version = "0.1.97") {
  return { path, version, sha256: "a".repeat(64) };
}

function validScenarioCEvidence() {
  return {
    observedAt: "2026-08-23T18:00:00+05:30",
    before: {
      viewright: nativeArtifact("/tmp/ViewRight-before.app"),
      handlers: [{ uti: "net.daringfireball.markdown", bundleId: "abnerworks.Typora" }],
    },
    after: {
      viewright: nativeArtifact("/tmp/ViewRight-after.app"),
      handlers: [{ uti: "net.daringfireball.markdown", bundleId: "app.viewright" }],
    },
    events: [
      {
        kind: "explicit-default",
        path: "/tmp/ViewRight-after.app",
        observedAt: "2026-08-23T18:00:01+05:30",
      },
    ],
    opens: [
      {
        fixturePath: "/tmp/fresh.md",
        appPath: "/Applications/ViewRight.app",
        bundleId: "app.viewright",
        observedAt: "2026-08-23T18:00:02+05:30",
      },
    ],
  };
}

test("scenario PASS requires artifact hashes, event, and open observations", () => {
  const evidence = validScenarioCEvidence();
  expect(validateScenarioEvidence("C", evidence)).toMatchObject({ supplied: true, valid: true });
  expect(
    matrixStatus("C", {
      typora: { installed: true },
      viewright: { installed: true },
      fixture: { exists: true },
      evidence,
    }),
  ).toMatchObject({ status: "PASS", evidence: { valid: true } });
});

test("registration-only evidence cannot produce a scenario PASS", () => {
  const evidence = validScenarioCEvidence();
  evidence.events[0].kind = "reregister";
  const result = validateScenarioEvidence("C", evidence);
  expect(result.valid).toBe(false);
  expect(result.errors.join(" ")).toMatch(/observed event/);
  expect(
    matrixStatus("C", {
      typora: { installed: true },
      viewright: { installed: true },
      fixture: { exists: true },
      evidence,
    }).status,
  ).toBe("NOT_RUN");
});

test("scenario event path must match installed artifact", () => {
  const evidence = validScenarioCEvidence();
  evidence.events[0].path = "/tmp/another-app.app";
  expect(validateScenarioEvidence("C", evidence)).toMatchObject({ valid: false });
});

test("ViewRight update requires version or binary delta", () => {
  const artifact = nativeArtifact("/Applications/ViewRight.app");
  const evidence = {
    observedAt: "2026-08-23T18:00:00+05:30",
    before: { viewright: artifact, handlers: [] },
    after: { viewright: { ...artifact }, handlers: [] },
    events: [
      {
        kind: "update",
        path: artifact.path,
        observedAt: "2026-08-23T18:00:01+05:30",
      },
    ],
    opens: [
      {
        fixturePath: "/tmp/fresh.md",
        appPath: artifact.path,
        bundleId: "app.viewright",
        observedAt: "2026-08-23T18:00:02+05:30",
      },
    ],
  };
  expect(validateScenarioEvidence("E", evidence)).toMatchObject({
    valid: false,
    errors: expect.arrayContaining([expect.stringMatching(/version or binary/)]),
  });
  evidence.after.viewright = { ...artifact, version: "0.1.98" };
  expect(validateScenarioEvidence("E", evidence)).toMatchObject({ valid: true });
});
