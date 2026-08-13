import { describe, expect, it } from "vitest";
import { documentMenuItems, type DocMenuItemId } from "./DocumentContextMenu";

const ids = (items: { id: DocMenuItemId }[]) => items.map((i) => i.id);
const disabled = (items: { id: DocMenuItemId; disabled: boolean }[]) =>
  items.filter((i) => i.disabled).map((i) => i.id);

describe("documentMenuItems", () => {
  it("editable surface with a selection offers the full edit set", () => {
    const items = documentMenuItems({ editable: true, hasSelection: true, canCopyContents: true });
    expect(ids(items)).toEqual(["cut", "copy", "paste", "selectAll", "copyContents"]);
    expect(disabled(items)).toEqual([]);
  });

  it("editable surface without a selection disables Cut and Copy but keeps Paste/Select all", () => {
    const items = documentMenuItems({ editable: true, hasSelection: false, canCopyContents: true });
    expect(ids(items)).toEqual(["cut", "copy", "paste", "selectAll", "copyContents"]);
    expect(disabled(items)).toEqual(["cut", "copy"]);
  });

  it("read-only surface omits Cut/Paste", () => {
    const items = documentMenuItems({ editable: false, hasSelection: true, canCopyContents: true });
    expect(ids(items)).toEqual(["copy", "selectAll", "copyContents"]);
    expect(disabled(items)).toEqual([]);
  });

  it("read-only with no selection still allows Select all + Copy contents", () => {
    const items = documentMenuItems({
      editable: false,
      hasSelection: false,
      canCopyContents: true,
    });
    expect(ids(items)).toEqual(["copy", "selectAll", "copyContents"]);
    expect(disabled(items)).toEqual(["copy"]);
  });

  it("drops Copy contents for non-text formats", () => {
    const items = documentMenuItems({
      editable: false,
      hasSelection: true,
      canCopyContents: false,
    });
    expect(ids(items)).toEqual(["copy", "selectAll"]);
  });

  it("puts the separator before Select all", () => {
    const items = documentMenuItems({ editable: true, hasSelection: true, canCopyContents: false });
    expect(items.find((i) => i.separatorBefore)?.id).toBe("selectAll");
  });
});
