import { afterEach, beforeEach, describe, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { Base as ActiveJobBase } from "@blazetrails/activejob";
import { TestHelper } from "@blazetrails/activejob/test-helper";
import { AnalyzeJob } from "@blazetrails/activestorage";
import { Base } from "@blazetrails/activerecord";
import { File } from "@blazetrails/ruby-compat/file";
import { include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";
import type { Generation, Rack } from "../../support/isolation/abstract-unit.js";
import "../../support/isolation/abstract-unit.js";
import { TRAILS_FRAMEWORK_ROOT } from "../../support/isolation/paths.js";

interface ActiveStorageEngineTest extends Generation, Pick<Rack, "app">, TestHelper {}
class ActiveStorageEngineTest extends TestCase {
  test(): void {}
}
include(ActiveStorageEngineTest, Isolation);
include(ActiveStorageEngineTest, TestHelper);

ActiveStorageEngineTest.fileFixturePath = `${TRAILS_FRAMEWORK_ROOT}/packages/activestorage/test/fixtures/files`;

type User = Base & { setAvatar(attachable: unknown): Promise<void> };

describe("ApplicationTests::ActiveStorageEngineTest", { timeout: 300_000 }, () => {
  let t: ActiveStorageEngineTest;
  let queueAdapter: typeof ActiveJobBase._queueAdapter;

  beforeEach(async () => {
    queueAdapter = ActiveJobBase._queueAdapter;
    t = new ActiveStorageEngineTest("test");
    await t.beforeSetup();
    await t.buildApp();

    await t.trails("active_storage:install");

    await t.trails("generate", "model", "user", "name:string", "avatar:attachment");
    await t.trails("db:migrate");
  });

  afterEach(async () => {
    await Base.removeConnection();
    await t.teardownApp();
    await t.afterTeardown();
    ActiveJobBase._queueAdapter = queueAdapter;
  });

  async function newUser(): Promise<User> {
    const User = constGet(TopLevel, "User") as new (attributes: object) => User;
    const user = new User({ name: "Test User" });
    await user.setAvatar(t.fileFixture("racecar.jpg"));
    return user;
  }

  it("analyzers default", async () => {
    await t.app("development");

    const user = await newUser();

    await t.assertEnqueuedWith({ job: AnalyzeJob }, async () => {
      await user.saveBang();
    });
  });

  it("analyzers empty", async () => {
    await t.addToConfig("this.config.activeStorage.analyzers = [];");

    await t.app("development");

    const user = await newUser();

    await t.assertNoEnqueuedJobs({}, async () => {
      await user.saveBang();
    });
  });

  it("analyzers not empty", async () => {
    const application = await t.appPath("config/application.ts");
    await t.appFile(
      "config/application.ts",
      `import { ImageAnalyzer } from "@blazetrails/activestorage";
${await File.readAsync(application)}`,
    );
    await t.addToConfig("this.config.activeStorage.analyzers = [ImageAnalyzer];");

    await t.app("development");

    const user = await newUser();

    await t.assertEnqueuedWith({ job: AnalyzeJob }, async () => {
      await user.saveBang();
    });
  });
});
