import { expect, test } from "vitest";
import { directedHeavyPairs, parseArgs } from "./run-resource-native-scenarios.mjs";

const fixtures = [
  { format: "docx", path: "/tmp/a.docx" },
  { format: "pdf", path: "/tmp/b.pdf" },
  { format: "image", path: "/tmp/c.png" },
];

test("Scenario C/D runner parses bounded native scenario input", () => {
  const parsed = parseArgs([
    "--fixture",
    "docx=/tmp/a.docx",
    "--fixture",
    "pdf=/tmp/b.pdf",
    "--fixture",
    "image=/tmp/c.png",
    "--switch",
    "--stress",
    "10,50",
    "--output",
    "/tmp/resource-scenarios.json",
  ]);
  expect(parsed.switchPairs).toBe(true);
  expect(parsed.stress).toEqual([10, 50]);
  expect(directedHeavyPairs(fixtures)).toHaveLength(6);
});

test("Scenario D refuses a fake dirty-DOCX or PDF-free mix", () => {
  expect(() =>
    parseArgs([
      "--fixture",
      "docx=/tmp/a.docx",
      "--fixture",
      "image=/tmp/c.png",
      "--stress",
      "10",
      "--output",
      "/tmp/resource-scenarios.json",
    ]),
  ).toThrow(/pdf fixture/);
  expect(() =>
    parseArgs([
      "--fixture",
      "pdf=/tmp/b.pdf",
      "--fixture",
      "image=/tmp/c.png",
      "--stress",
      "10",
      "--output",
      "/tmp/resource-scenarios.json",
    ]),
  ).toThrow(/docx fixture/);
});
