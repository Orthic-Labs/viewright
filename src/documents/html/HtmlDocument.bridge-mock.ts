import { vi } from "vitest";

const bridge = vi.hoisted(() => ({
  readDocument: vi.fn(async () => ({ content: "<p>nav</p>" })),
  grantRelativeFile: vi.fn(async () => null),
  openExternal: vi.fn(async () => {}),
  openFileDialog: vi.fn(async () => null),
  readRelativeAsset: vi.fn(async () => null),
  readRelativeScript: vi.fn(async () => null),
  openDevtools: vi.fn(async () => {}),
  onContextViewSource: vi.fn(async () => () => {}),
  onContextOpenLinkTab: vi.fn(async () => () => {}),
  onContextOpenLinkExternal: vi.fn(async () => () => {}),
  getSettingsMirror: vi.fn(async () => null),
  isBrowserQaMode: vi.fn(() => false),
  setMacShellMaterial: vi.fn(async () => false),
  setSettingsMirror: vi.fn(async () => {}),
}));

vi.mock("../../state/tauriBridge", () => bridge);
