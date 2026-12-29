import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { File } from "@blazetrails/ruby-compat/file";
import { include } from "@blazetrails/ruby-compat/include";
import type { Generation } from "../../support/isolation/abstract-unit.js";
import "../../support/isolation/abstract-unit.js";

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
interface ActiveStorageBootTest extends Generation {}
class ActiveStorageBootTest extends TestCase {}
include(ActiveStorageBootTest, Isolation);

const RECORD_SDKS = `import { registerHooks } from "node:module";
globalThis.loadedSdks = [];
registerHooks({
  load(url, context, nextLoad) {
    const sdk = /node_modules\\/(@aws-sdk|@google-cloud|@azure)\\//.exec(url);
    if (sdk) globalThis.loadedSdks.push(sdk[1]);
    return nextLoad(url, context);
  },
});
`;

const PUTS_SERVICE = `const { Blob } = await import("@blazetrails/activestorage");
console.log("service", Blob.service.constructor.name, new Set(globalThis.loadedSdks).size);`;

describe("ActiveStorageBootTest", { timeout: 120_000 }, () => {
  let t: ActiveStorageBootTest;

  beforeEach(async () => {
    t = new ActiveStorageBootTest("test");
    await t.buildApp();
    const boot = await t.appPath("config/boot.ts");
    await t.appFile("config/boot.ts", `${RECORD_SDKS}${await File.readAsync(boot)}`);
  });

  afterEach(() => t.teardownApp());

  it("booting an app that names only Disk imports no cloud SDK", async () => {
    await t.appFile(
      "config/storage.ts",
      `export default { local: { service: "Disk", root: "storage" } };\n`,
    );
    await t.addToEnvConfig("development", `this.config.activeStorage.service = "local";`);

    expect(await t.trails("runner", PUTS_SERVICE)).toContain("service DiskService 0");
  });

  it("an initializer that imports Blob finds the configured service's adapter", async () => {
    await t.appFile(
      "config/storage.ts",
      `export default { cloud: { service: "S3", bucket: "bucket", region: "us-east-1" } };\n`,
    );
    await t.addToEnvConfig("development", `this.config.activeStorage.service = "cloud";`);
    await t.appFile(
      "config/initializers/early-blob.ts",
      `import { Blob } from "@blazetrails/activestorage";\nvoid Blob.service;\n`,
    );

    expect(await t.trails("runner", PUTS_SERVICE)).toContain("service S3Service 1");
  });
});
