// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The UI-polish motion (shell theme cross-fade, empty-state rise-in) is plain CSS transition +
// animation, so it is covered by the file's global prefers-reduced-motion reset. These tests pin
// that contract: if someone adds motion outside the reset's reach, or removes the reset, they fail.
const css = readFileSync(fileURLToPath(new URL("./index.css", import.meta.url)), "utf8");
const expandedSidebar = readFileSync(
  fileURLToPath(new URL("../app/sidebar/SidebarExpandedPanel.tsx", import.meta.url)),
  "utf8",
);
const collapsedSidebar = readFileSync(
  fileURLToPath(new URL("../app/sidebar/SidebarCollapsedRail.tsx", import.meta.url)),
  "utf8",
);

describe("index.css motion is reduced-motion safe", () => {
  it("keeps a global reduced-motion reset that zeroes transitions and animations", () => {
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toMatch(/transition-duration:\s*0\.01ms\s*!important/);
    expect(css).toMatch(/animation-duration:\s*0\.01ms\s*!important/);
  });

  it("implements the shell theme cross-fade as a transition on .vr-chrome (not the reader surface)", () => {
    // Registered custom props interpolate; the transition lives on .vr-chrome so only the shell
    // animates. --reader-surface must NOT be registered/transitioned (it sits behind PDF/canvas).
    expect(css).toMatch(/@property --panel\b/);
    expect(css).toMatch(/\.vr-chrome\s*\{[^}]*transition:[^}]*--panel 200ms/s);
    expect(css).not.toMatch(/@property --reader-surface\b/);
  });

  it("composes sidebar width motion with the shell colour transition", () => {
    expect(css).toMatch(
      /\.vr-chrome\.vr-sidebar-shell\s*\{[^}]*transition:[^}]*width 200ms[^}]*--panel 200ms/s,
    );
    expect(expandedSidebar).toContain("vr-chrome vr-sidebar-shell");
    expect(collapsedSidebar).toContain("vr-chrome vr-sidebar-shell");
    expect(expandedSidebar).not.toContain("transition-[width]");
    expect(collapsedSidebar).not.toContain("transition-[width]");
  });

  it("plays the empty-state entrance once via a plain CSS animation", () => {
    expect(css).toContain("@keyframes vr-rise-in");
    expect(css).toMatch(/\.vr-rise\s*\{[^}]*animation:\s*vr-rise-in/s);
  });
});
