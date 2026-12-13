import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { I18n } from "@blazetrails/activesupport";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { include } from "@blazetrails/ruby-compat/include";
import { Rack, type Generation } from "../../support/isolation/abstract-unit.js";
import { Trails } from "../../../lib/trails.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
interface I18nLoadPathTest extends Generation, Pick<Rack, "_app"> {}
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
class I18nLoadPathTest extends TestCase {}
include(I18nLoadPathTest, Isolation);
include(I18nLoadPathTest, Rack);
registerSpecType(/^I18nLoadPathTest$/, I18nLoadPathTest);

describe("I18nLoadPathTest", { timeout: 120_000 }, () => {
  let t: I18nLoadPathTest;
  let outside: string | undefined;

  beforeEach(async () => {
    t = new I18nLoadPathTest("test");
    await t.buildApp();
    await FileUtils.rmRfAsync(`${await t.appPath()}/config/environments`);
    await import("../../../lib/all.js");
    const appPath = await t.appPath();
    outside = File.join(File.dirname(appPath), `locales-${File.basename(appPath)}`);
    await FileUtils.mkdirPAsync(outside);
  });

  afterEach(async () => {
    if (outside) await FileUtils.rmRfAsync(outside);
    await t.teardownApp();
  });

  it("reloads when a load path file outside Trails.root changes", async () => {
    const file = `${outside}/en.yml`;
    await File.writeAsync(file, `en:\n  foo: "1"\n`);
    await t.addToConfig(`
        this.config.enableReloading = true;
        this.config.i18n.loadPath = [${JSON.stringify(file)}];
`);
    await import(`${await t.appPath()}/config/environment.ts`);

    expect(file.startsWith(String(Trails.root()))).toBe(false);
    expect(I18n.loadPath()).toContain(file);
    const updated = () =>
      (Trails.application!.reloaders as { isUpdated(): boolean }[]).filter((reloader) =>
        reloader.isUpdated(),
      );
    expect(updated()).toHaveLength(0);

    await new Promise((resolve) => setTimeout(resolve, 1100));
    await File.writeAsync(file, `en:\n  foo: "2"\n`);

    expect(updated()).toHaveLength(1);
  });
});
