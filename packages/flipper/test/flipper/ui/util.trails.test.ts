import { File } from "@blazetrails/ruby-compat/file";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { describe, expect, it } from "vitest";
import { UI } from "../../../lib/ui.js";

describe("Flipper::UI", () => {
  it("does not check the version by default", () => {
    expect(new UI.Configuration().versionCheckEnabled).toBe(false);
  });

  it("rejects an unknown banner class", () => {
    expect(() => (new UI.Configuration().bannerClass = "puce")).toThrow(
      "The banner_class provided 'puce' is not one of: danger, dark, info, light, primary, secondary, success, warning",
    );
  });

  it("serves the files whose integrity hashes the layout sends", async () => {
    for (const [src, hash] of Object.entries(UI.Action.SOURCES)) {
      const bytes = await File.binreadAsync(UI.root.join("public").join(src.slice(1)).toString());
      expect(`sha384-${OpenSSL.Digest.SHA384.base64digest(bytes)}`, src).toBe(hash);
    }
  });
});
