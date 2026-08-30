import { describe, expect, it } from "vitest";
import { loadTabWarmOrder, restoredTabWarmOrder, saveTabWarmOrder } from "./tabWarmOrder";

describe("tab warm order", () => {
  it("loads unique valid paths & ignores corrupt storage", () => {
    expect(
      loadTabWarmOrder({ getItem: () => JSON.stringify(["/a.pdf", 4, "/a.pdf", "/b.docx"]) }),
    ).toEqual(["/a.pdf", "/b.docx"]);
    expect(loadTabWarmOrder({ getItem: () => "{" })).toEqual([]);
  });

  it("saves a bounded unique order", () => {
    let stored = "";
    saveTabWarmOrder(["/a.pdf", "/a.pdf", "/b.docx"], {
      setItem: (_key, value) => {
        stored = value;
      },
    });
    expect(JSON.parse(stored)).toEqual(["/a.pdf", "/b.docx"]);
  });

  it("uses saved activation order, then active-tab proximity", () => {
    expect(
      restoredTabWarmOrder(
        ["/one.md", "/two.docx", "/three.pdf", "/four.html", "/five.txt"],
        "/three.pdf",
        ["/five.txt", "/missing.pdf", "/two.docx"],
      ),
    ).toEqual(["/five.txt", "/two.docx", "/four.html", "/one.md"]);
  });
});
