import { include, onLoad, type Extended } from "@blazetrails/activesupport";
import { TestCase } from "@blazetrails/activesupport/test-case";
import "@blazetrails/activesupport/testing/autorun";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Parallelization } from "@blazetrails/activesupport/testing/parallelization";
import { TestDatabases } from "@blazetrails/activerecord/test-databases";
import { TestFixtures, type ClassMethods } from "@blazetrails/activerecord/test-fixtures";
import { QueryAssertions } from "@blazetrails/activerecord/testing/query-assertions";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbModDefineMethod } from "@blazetrails/ruby-compat/object";
import { abort, env } from "@blazetrails/ruby-compat/process-adapter";
import { setEngineRoot } from "./app-path.js";
import { ActionMailer } from "@blazetrails/actionmailer/namespaces";
import { ActiveJob } from "@blazetrails/activejob";
import type { TestCase as ActionControllerTestCase } from "@blazetrails/actionpack/testing";
import { Trails } from "./trails.js";
import { beforeAll } from "vitest";

declare module "@blazetrails/activesupport/test-case" {
  namespace TestCase {
    const setFixtureClass: Extended<typeof ClassMethods>["setFixtureClass"];
    const fixtures: Extended<typeof ClassMethods>["fixtures"];
    const setupFixtureAccessors: Extended<typeof ClassMethods>["setupFixtureAccessors"];
    const usesTransaction: Extended<typeof ClassMethods>["usesTransaction"];
    const isUsesTransaction: Extended<typeof ClassMethods>["isUsesTransaction"];
    const skipTransactionalTestsForDatabase: Extended<
      typeof ClassMethods
    >["skipTransactionalTestsForDatabase"];
    const useTransactionalTestsForDatabase: Extended<
      typeof ClassMethods
    >["useTransactionalTestsForDatabase"];
    let fixturePaths: string[];
    let fixtureTableNames: string[];
    let fixtureClassNames: Record<string, unknown>;
    let useTransactionalTests: boolean;
    let useInstantiatedFixtures: boolean | string;
    let preLoadedFixtures: boolean;
    let lockThreads: boolean;
    let fixtureSets: Record<string, string>;
  }
}

interface FixtureHost {
  fixturePaths: string[];
  fileFixturePath?: string;
}

if (Trails.env.isProduction()) {
  abort("Abort testing: Your Trails environment is running in production mode!");
}

/** @inventedArm if — PERMANENT */
if (env.ENGINE_ROOT != null) setEngineRoot(env.ENGINE_ROOT);

/** @inventedArm if — PERMANENT */
if (env.TRAILS_TEST_PARALLELIZE_WITH === "processes") {
  const number = (TestCase.parallelWorkerId = Number(env.VITEST_POOL_ID) - 1);
  let called = 0;
  const afterFork = async (): Promise<void> => {
    while (called < Parallelization.afterForkHooks.length) {
      await Parallelization.afterForkHooks[called++](number);
    }
  };
  await afterFork();
  beforeAll(afterFork, 0);
  (
    globalThis as typeof globalThis & {
      __vitest_worker__: { onCleanup(listener: () => Promise<void>): void };
    }
  ).__vitest_worker__.onCleanup(async () => {
    for (const cb of Parallelization.runCleanupHooks) await cb(number);
  });
}

await import("./testing/maintain-test-schema.js");
/** @noRailsEquivalent PERMANENT */
await Trails.application!.executor.wrap(() => {});

const root = Trails.root();

onLoad("active_support_test_case", function (this: typeof TestCase & FixtureHost) {
  include(this, TestDatabases);
  include(this, TestFixtures);
  include(this, QueryAssertions);
  if (env.TRAILS_TEST_PARALLELIZE_WITH === "threads") TestCase.lockThreads = false;

  this.fixturePaths.push(`${root}/test/fixtures/`);
  this.fileFixturePath = `${root}/test/fixtures/files`;
});

onLoad("action_dispatch_integration_test", function (this: FixtureHost) {
  this.fixturePaths = [...this.fixturePaths, ...TestCase.fixturePaths];
});

onLoad("action_controller_test_case", function (this: typeof ActionControllerTestCase) {
  registerSpecType(
    this,
    undefined,
    (desc: string) => this.determineDefaultControllerClass(desc) != null,
  );

  function beforeSetup(this: { routes?: unknown }) {
    this.routes = Trails.application!.routes();
    return rbCallSuper(this, beforeSetup);
  }
  rbModDefineMethod(this, "beforeSetup", beforeSetup);
});

onLoad("action_dispatch_integration_test", function (this: typeof TestCase) {
  function beforeSetup(this: { routes?: unknown }) {
    this.routes = Trails.application!.routes();
    return rbCallSuper(this, beforeSetup);
  }
  rbModDefineMethod(this, "beforeSetup", beforeSetup);
});

await ActionMailer.loadPath["action_mailer/test_helper"]();
await ActiveJob.loadPath["active_job/test_helper"]();
