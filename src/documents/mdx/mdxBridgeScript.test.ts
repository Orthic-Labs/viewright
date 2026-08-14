// @vitest-environment node

import { Script } from "node:vm";
import { describe, expect, it } from "vitest";
import { mdxBridgeScript } from "./mdxBridgeScript";

describe("mdxBridgeScript", () => {
  it("parses as executable iframe JavaScript after protocol substitution", () => {
    expect(() => new Script(mdxBridgeScript("runtime-parse-qa"))).not.toThrow();
  });
});
