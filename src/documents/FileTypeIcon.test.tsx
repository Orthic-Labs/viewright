// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FileTypeIcon } from "./FileTypeIcon";
import { THEMES } from "../settings/themes";
import type { DocFormat } from "./types";

afterEach(cleanup);

function srgb(channel: number): number {
  const normalized = channel / 255;
  return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
}

function rgb(color: string): [number, number, number] {
  const hex = /^#?([0-9a-f]{6})$/i.exec(color);
  if (hex) {
    const value = Number.parseInt(hex[1], 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  }
  const fn = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/i.exec(color);
  if (fn) return [Number(fn[1]), Number(fn[2]), Number(fn[3])];
  throw new Error(`Unsupported color: ${color}`);
}

function luminance(color: string): number {
  const [r, g, b] = rgb(color);
  return 0.2126 * srgb(r) + 0.7152 * srgb(g) + 0.0722 * srgb(b);
}

function contrast(a: string, b: string): number {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe("FileTypeIcon", () => {
  // Tiles are `color-mix(in srgb, <format> N%, var(--panel))` with a label mixed toward var(--paper).
  // Badges sit on window chrome (`.vr-chrome` maps --panel/--paper to chrome/chromePaper), so check
  // the resolved mix against every shipped theme's chrome pair.
  function mix(color: string, pct: number, base: string): string {
    const a = rgb(color);
    const b = rgb(base);
    const c = a.map((v, i) => Math.round(v * (pct / 100) + b[i] * (1 - pct / 100)));
    return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
  }
  function mixParts(value: string): [string, number] {
    const m = /color-mix\(in srgb, (#[0-9a-f]{6}) (\d+)%/i.exec(value);
    if (!m) throw new Error(`Unexpected tile colour: ${value}`);
    return [m[1], Number(m[2])];
  }

  it.each(["pdf", "md", "mdx", "html", "docx", "image", "web", "txt", "unknown"] as DocFormat[])(
    "keeps the %s badge label at AA contrast on every theme's chrome",
    (format) => {
      render(<FileTypeIcon format={format} />);
      const badge = screen.getByRole("img");
      const [fg, fgPct] = mixParts(badge.style.color);
      const [bg, bgPct] = mixParts(badge.style.background);
      for (const theme of THEMES) {
        const shell = theme.tokens;
        const ratio = contrast(mix(fg, fgPct, shell.chromePaper), mix(bg, bgPct, shell.chrome));
        expect(ratio, `${format} on ${theme.id}`).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it("renders four-letter extensions as a deliberate 2x2 badge", () => {
    render(<FileTypeIcon format="docx" path="D:\\docs\\contract.docx" />);
    const badge = screen.getByRole("img", { name: "DOCX file" });
    expect(badge).toHaveTextContent("DOCX");
    expect(badge).toHaveStyle({ display: "grid" });
  });

  it("uses the real text/code extension instead of the internal TXT renderer format", () => {
    render(<FileTypeIcon format="txt" path="D:\\project\\app.tsx" />);
    const badge = screen.getByRole("img", { name: "TSX file" });
    expect(badge).toHaveTextContent("TSX");
  });

  it("keeps plain TXT as TXT", () => {
    render(<FileTypeIcon format="txt" path="D:\\notes\\scratch.txt" />);
    expect(screen.getByRole("img", { name: "TXT file" })).toHaveTextContent("TXT");
  });

  it("renders HTML as a deliberate 2x2 HTML badge", () => {
    render(<FileTypeIcon format="html" path="D:\\site\\index.html" />);
    const badge = screen.getByRole("img", { name: "HTML file" });
    expect(badge).toHaveTextContent("HTML");
    expect(badge).toHaveStyle({ display: "grid" });
  });
});
