import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";
import { NoMethodError, RuntimeError } from "@blazetrails/ruby-compat";
import { Configurator } from "../../lib/service/configurator.js";
import { DiskService } from "../../lib/service/disk-service.js";
import { MirrorService } from "../../lib/service/mirror-service.js";

describe("Configurator.load", () => {
  it("raises Missing service adapter for a service with no file", async () => {
    const configurations = { bigfoot: { service: "Bigfoot" } };
    await Configurator.load(configurations);
    expect(() => Configurator.build("bigfoot", configurations)).toThrow(
      new RuntimeError('Missing service adapter for "Bigfoot"'),
    );
  });

  it("resolves seated services after load", async () => {
    const configurations = {
      local: { service: "Disk", root: "path" },
      mirror: { service: "Mirror", primary: "local", mirrors: ["local"] },
    };
    await Configurator.load(configurations);
    expect(Configurator.build("local", configurations)).toBeInstanceOf(DiskService);
    expect(Configurator.build("mirror", configurations)).toBeInstanceOf(MirrorService);
  });

  it.each([
    [null, new NoMethodError("undefined method 'fetch' for nil")],
    [
      undefined,
      new RuntimeError(
        "Missing configuration for the :amazon Active Storage service. Configurations available for [:amazon, :local]",
      ),
    ],
  ])("skips an entry that is %s, and building it raises", async (amazon, error) => {
    const configurations = { amazon, local: { service: "Disk", root: "path" } } as never;
    await Configurator.load(configurations);
    expect(Configurator.build("local", configurations)).toBeInstanceOf(DiskService);
    expect(() => Configurator.build("amazon", configurations)).toThrow(error);
  });

  it("imports no cloud SDK for a configuration that names only Disk", async () => {
    const { stdout } = await promisify(execFile)(process.execPath, [
      "--input-type=module",
      "-e",
      `import { registerHooks } from "node:module";
       const seen = [];
       registerHooks({ resolve(specifier, context, next) {
         if (/^@(aws-sdk|google-cloud|azure)\\//.test(specifier)) seen.push(specifier);
         return next(specifier, context);
       } });
       const { Configurator } = await import(${JSON.stringify(import.meta.resolve("@blazetrails/activestorage/service/configurator"))});
       await Configurator.load({ local: { service: "Disk", root: "path" } });
       console.log(JSON.stringify(seen));`,
    ]);
    expect(stdout.trim().split("\n").at(-1)).toBe("[]");
  }, 60_000);
});
