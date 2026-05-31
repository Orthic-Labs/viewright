// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "../../settings/settings";
import { TextEditor } from "./TxtEditor";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe("CodeMirror source editor adapter", () => {
  it("backs Markdown source with a CodeMirror surface and a source gutter", () => {
    const { container } = render(
      <SettingsProvider>
        <TextEditor text={"# Title\n\nBody"} onChange={vi.fn()} onSave={vi.fn()} registerSearchProvider={vi.fn()} markdownToolbar />
      </SettingsProvider>,
    );

    expect(container.querySelector(".cm-editor")).toBeInTheDocument();
    expect(container.querySelector(".cm-gutters")).toBeInTheDocument();
  });

  it("keeps plain TXT clean without a source gutter", () => {
    const { container } = render(
      <SettingsProvider>
        <TextEditor text={"plain\ntext"} onChange={vi.fn()} onSave={vi.fn()} registerSearchProvider={vi.fn()} language="plain" />
      </SettingsProvider>,
    );

    expect(container.querySelector(".cm-editor")).toBeInTheDocument();
    expect(container.querySelector(".cm-gutters")).not.toBeInTheDocument();
  });

  it("treats HTML source as a code surface with gutter affordances", () => {
    const { container } = render(
      <SettingsProvider>
        <TextEditor text={"<!doctype html>\n<html>\n</html>"} onChange={vi.fn()} onSave={vi.fn()} registerSearchProvider={vi.fn()} language="html" />
      </SettingsProvider>,
    );

    expect(container.querySelector(".cm-editor")).toBeInTheDocument();
    expect(container.querySelector(".cm-gutters")).toBeInTheDocument();
    expect(container.querySelector(".cm-foldGutter")).toBeInTheDocument();
  });
});
