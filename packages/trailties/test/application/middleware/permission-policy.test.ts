import { afterEach, beforeEach, describe, it } from "vitest";
import { TestCase } from "@blazetrails/activesupport/test-case";
import { Isolation } from "@blazetrails/activesupport/testing/isolation";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { assertRaises } from "@blazetrails/activesupport/testing/assertions";
import { ActionController } from "@blazetrails/actionpack";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { rbModRemoveConst } from "@blazetrails/ruby-compat/variable";
import { Trails } from "../../../lib/trails.js";
import type { Generation, Rack } from "../../support/isolation/abstract-unit.js";
import "../../support/isolation/abstract-unit.js";

interface PermissionPolicyTest extends Generation, Pick<Rack, "app" | "get"> {}
class PermissionPolicyTest extends TestCase {}
include(PermissionPolicyTest, Isolation);
registerSpecType(/^PermissionPolicyTest$/, PermissionPolicyTest);

describe("PermissionPolicyTest", { timeout: 120_000 }, () => {
  let t: PermissionPolicyTest;

  beforeEach(async () => {
    t = new PermissionPolicyTest("test");
    await t.buildApp();
  });

  afterEach(() => t.teardownApp());

  // PERMANENT-SKIP: packages/trailties/CLAUDE.md, "A framework's load hooks have run by the end of boot (`ActiveSupport.on_load`)".
  it.skip("overriding permissions_policy raises if no global policy configured", async () => {
    await t.makeBasicApp();
    Trails.application!.config.actionDispatch.showExceptions = "none";

    class OmgController extends ActionController.Base {
      static {
        this.permissionsPolicy(undefined, (f) => {
          f.gyroscope(":none");
        });
      }

      index() {
        return this.head(":ok");
      }
    }
    constSet(TopLevel, "OmgController", OmgController);
    try {
      await assertRaises([RuntimeError], { match: /Cannot override permissions_policy/ }, () =>
        t.get("/"),
      );
    } finally {
      rbModRemoveConst(TopLevel, "OmgController");
    }
  });
});
