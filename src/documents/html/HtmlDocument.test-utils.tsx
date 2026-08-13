import { cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, vi } from "vitest";
import { SettingsProvider } from "../../settings/settings";
import { BlockDraftProvider } from "../../app/BlockDraftContext";
import { createBlockDraftRegistry } from "../../app/blockDrafts";
import type { SearchProvider } from "../types";
import type { HtmlDocument } from "./HtmlDocument";
import type { HtmlPageBuffer } from "./sessionTypes";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const noop = () => {};
export type Overrides = Partial<Parameters<typeof HtmlDocument>[0]>;

export const makeProps = (overrides: Overrides = {}) => ({
  entryPath: "D:\\site\\index.html",
  view: "interactive" as const,
  text: "<h1>Hi</h1>",
  onChange: noop,
  registerSearchProvider: noop,
  pageBuffers: {} as Record<string, HtmlPageBuffer>,
  applyNonce: 0 as number | undefined,
  dirtyPagePaths: [] as string[],
  onEnsurePage: noop,
  onPageChange: noop,
  onSetActivePage: noop,
  onSavePage: noop,
  onDiscardPage: noop,
  onReloadFromDisk: noop,
  ...overrides,
});

export const renderWithSettings = (children: ReactNode) =>
  render(
    <SettingsProvider>
      <BlockDraftProvider registry={createBlockDraftRegistry()}>{children}</BlockDraftProvider>
    </SettingsProvider>,
  );

export const toggleSource = () => window.dispatchEvent(new Event("viewright:html-toggle-source"));

export const providersFrom = (fn: ReturnType<typeof vi.fn>): SearchProvider[] =>
  fn.mock.calls.map((c) => c[0]).filter((p: SearchProvider | null): p is SearchProvider => !!p);
