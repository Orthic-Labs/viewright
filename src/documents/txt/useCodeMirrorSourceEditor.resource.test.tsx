// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SettingsProvider } from "../../settings/settings";

const { acquireResource, releaseResource } = vi.hoisted(() => ({
  acquireResource: vi.fn(),
  releaseResource: vi.fn(),
}));

vi.mock("../../app/resourceCensus", () => ({
  acquireResource: acquireResource.mockImplementation(() => releaseResource),
}));
vi.mock("../../app/documentPrinting", () => ({ printDocumentContent: vi.fn() }));

import { TextEditor } from "./TxtEditor";

afterEach(() => {
  cleanup();
  acquireResource.mockClear();
  releaseResource.mockClear();
});

describe("CodeMirror source resource ownership", () => {
  it.each([
    ["plain", "/docs/notes.txt", "txt"],
    ["html", "/site/about.html", "html"],
  ] as const)(
    "attributes %s source to its exact document path",
    (language, documentPath, format) => {
      const view = render(
        <SettingsProvider>
          <TextEditor
            documentPath={documentPath}
            language={language}
            text="source"
            onChange={vi.fn()}
            onSave={vi.fn()}
            registerSearchProvider={vi.fn()}
          />
        </SettingsProvider>,
      );

      expect(acquireResource).toHaveBeenCalledWith({
        kind: "codemirror-view",
        documentPath,
        format,
      });
      view.unmount();
      expect(releaseResource).toHaveBeenCalledOnce();
    },
  );
});
