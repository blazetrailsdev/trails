import { Digest } from "@blazetrails/ruby-compat/digest";
import { File } from "@blazetrails/ruby-compat/file";
import { build, type Rolldown } from "vite";
import { describe, expect, it } from "vitest";

const SCRIPT = "../app/assets/javascript/devise/webauthn.js";

describe("the browser script", () => {
  it("is the gem's own file", () => {
    const script = File.read(File.expandPath(SCRIPT, import.meta.dirname));

    expect(Digest.SHA256.hexdigest(script)).toBe(
      "50ab9339d30341393eb652465619df5308911a4da257f3914a0a3088d4ef9782",
    );
  });

  it("builds with Vite, and imports nothing", async () => {
    const [{ output }] = (await build({
      configFile: false,
      logLevel: "silent",
      build: {
        write: false,
        lib: { entry: File.expandPath(SCRIPT, import.meta.dirname), formats: ["es"] },
      },
    })) as Rolldown.RolldownOutput[];

    expect(output).toHaveLength(1);
    expect(output[0].imports).toEqual([]);
    expect(output[0].code).toContain("webauthn-create");
    expect(output[0].code.length).toBeLessThan(10_000);
  });
});
