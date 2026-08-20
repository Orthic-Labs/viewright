import { expect, test } from "vitest";
import { parseArgs } from "./run-resource-native-first-open.mjs";

test("native collector accepts shell plus one fixture per supported format", () => {
  const parsed = parseArgs([
    "--shell",
    "--fixture",
    "pdf=/tmp/sample.pdf",
    "--output",
    "/tmp/evidence.json",
  ]);
  expect(parsed.shell).toBe(true);
  expect(parsed.scenario).toBe("B");
  expect(parsed.fixtures.map((fixture) => fixture.format)).toEqual(["pdf"]);
});

test("native collector rejects ambiguous or duplicate fixture cases", () => {
  expect(() =>
    parseArgs(["--fixture", "pdf:/tmp/sample.pdf", "--output", "/tmp/evidence.json"]),
  ).toThrow(/<format>=<path>/);
  expect(() =>
    parseArgs([
      "--fixture",
      "pdf=/tmp/a.pdf",
      "--fixture",
      "pdf=/tmp/b.pdf",
      "--output",
      "/tmp/evidence.json",
    ]),
  ).toThrow(/may appear once/);
  expect(() =>
    parseArgs(["--fixture", "pdf=/tmp/a.pdf", "--scenario", "D", "--output", "/tmp/evidence.json"]),
  ).toThrow(/B or E/);
});
