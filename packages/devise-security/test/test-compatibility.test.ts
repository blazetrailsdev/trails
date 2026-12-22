import { describe, it } from "vitest";
import { assertNothingRaised } from "@blazetrails/activesupport/testing/assertions";
import "./test-helper.js";
import { User } from "./dummy/app/models/user.js";
import { DEVISE_ORM } from "./orm/active-record.js";

describe("TestCompatibility", () => {
  it.skipIf(DEVISE_ORM !== "active_record")("can access ActiveRecord namespace", async () => {
    await assertNothingRaised(() => new User().someMethodCallingActiveRecord());
  });

  // PERMANENT-SKIP: trails has no Mongoid ORM port
  it.skip("can access Mongoid namespace", () => {});
});
