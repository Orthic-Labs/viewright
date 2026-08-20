import { describe, expect, it } from "vitest";
import { parseResourceMatrixPlan } from "./resourceCensusDev";

const fixture = {
  source_filename: "sample.docx",
  bytes: 12,
  sha256: "a".repeat(64),
};

describe("resource matrix native plans", () => {
  it("accepts a distinct heavy A→B→A plan", () => {
    expect(
      parseResourceMatrixPlan(
        JSON.stringify({
          scenario: "C",
          a: { format: "docx", path: "/tmp/a.docx", fixture },
          b: {
            format: "pdf",
            path: "/tmp/b.pdf",
            fixture: { ...fixture, source_filename: "b.pdf" },
          },
        }),
      ),
    ).toMatchObject({ scenario: "C" });
  });

  it("requires every stress copy plus a real DOCX target", () => {
    const docx = { format: "docx", path: "/tmp/a.docx", fixture };
    const pdf = {
      format: "pdf",
      path: "/tmp/b.pdf",
      fixture: { ...fixture, source_filename: "b.pdf" },
    };
    expect(
      parseResourceMatrixPlan(
        JSON.stringify({
          scenario: "D",
          tab_count: 10,
          dirty_docx_path: docx.path,
          fixtures: Array.from({ length: 10 }, (_, index) =>
            index % 2 === 0 ? { ...docx, path: `/tmp/a-${index}.docx` } : pdf,
          ),
        }),
      ),
    ).toBeNull();
    expect(
      parseResourceMatrixPlan(
        JSON.stringify({
          scenario: "D",
          tab_count: 10,
          dirty_docx_path: docx.path,
          fixtures: [docx, ...Array.from({ length: 9 }, () => pdf)],
        }),
      ),
    ).toMatchObject({ scenario: "D", tab_count: 10 });
  });

  it("rejects shell entries from document plans", () => {
    expect(
      parseResourceMatrixPlan(
        JSON.stringify({
          scenario: "D",
          tab_count: 10,
          dirty_docx_path: "/tmp/a.docx",
          fixtures: [
            { format: "docx", path: "/tmp/a.docx", fixture },
            ...Array.from({ length: 9 }, (_, index) => ({
              format: "shell",
              path: `/tmp/shell-${index}`,
              fixture,
            })),
          ],
        }),
      ),
    ).toBeNull();
  });
});
