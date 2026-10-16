// @vitest-environment node
import { describe, expect, it } from "vitest";
import { MDX_THEME_TOKEN_MAP, readMdxThemeVars } from "./mdxTheme";
import { mdxBridgeScript } from "./mdxBridgeScript";
import { MDX_THEME } from "./mdxProtocol";

const darkTokens: Record<string, string> = {
  "--paper": "#e8e2d8",
  "--muted": "#9a9184",
  "--muted-2": "#7d7467",
  "--line": "#3a342d",
  "--copper": "#5aa9e6",
  "--panel-2": "#262220",
  "--danger": "#e0785a",
};

const fakeRead = (_el: unknown, token: string) => darkTokens[token] ?? "";

describe("readMdxThemeVars", () => {
  it("maps app theme tokens onto the frame custom properties", () => {
    const vars = readMdxThemeVars({} as Element, fakeRead);
    expect(vars["--vr-fg"]).toBe("#e8e2d8");
    expect(vars["--vr-link"]).toBe("#5aa9e6");
    expect(vars["--vr-code-bg"]).toBe("#262220");
    expect(vars["--vr-error"]).toBe("#e0785a");
    expect(Object.keys(vars).sort()).toEqual(Object.keys(MDX_THEME_TOKEN_MAP).sort());
  });

  it("drops empty or unsafe values so a token cannot inject CSS", () => {
    const vars = readMdxThemeVars({} as Element, (_el, token) =>
      token === "--paper" ? "red;}body{display:none" : token === "--muted" ? "" : "#111",
    );
    expect(vars["--vr-fg"]).toBeUndefined();
    expect(vars["--vr-heading"]).toBeUndefined();
    expect(vars["--vr-muted"]).toBeUndefined();
    expect(vars["--vr-link"]).toBe("#111");
  });
});

describe("mdxBridgeScript", () => {
  it("substitutes the theme protocol token and runtime applies only --vr- names", () => {
    const script = mdxBridgeScript("sid-1");
    expect(script).not.toContain("__VR_MDX_THEME__");
    expect(script).toContain(JSON.stringify(MDX_THEME));
    expect(script).toContain("/^--vr-[a-z-]+$/");
  });

  it("bounds the height fallback poll instead of running forever", () => {
    const script = mdxBridgeScript("sid-1");
    expect(script).toContain("clearInterval(poll)");
    expect(script).not.toMatch(/^\s*setInterval\(reportHeight/m);
  });
});
