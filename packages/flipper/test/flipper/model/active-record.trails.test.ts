import { Base } from "@blazetrails/activerecord";
import { DelegateClass } from "@blazetrails/ruby-compat/delegate";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";
import { ActiveRecord } from "../../../lib/model/active-record.js";
import { captureOutput } from "../../support/spec-helpers.js";

class User extends Base {
  static {
    constSet(TopLevel, "User", this);
    include(this, ActiveRecord);
  }
}

class DelegatedUser extends DelegateClass(User) {}

describe("Flipper::Model::ActiveRecord", () => {
  beforeEach(async () => {
    await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
    await (
      await Base.leaseConnection()
    ).createTable("users", {}, (t) => {
      t.string("name");
    });
  });

  afterEach(async () => await Base.removeConnection());

  it("checks a delegated record as the record, and prints nothing", async () => {
    const user = await User.createBang({ name: "Test" });
    const other = await User.createBang({ name: "Other" });
    const output = await captureOutput(async () => {
      await Flipper.enableActor("something", user as never);
      expect(await Flipper.isEnabled("something", new DelegatedUser(user))).toBe(true);
      expect(await Flipper.isEnabled("something", new DelegatedUser(other))).toBe(false);
    });
    expect(output).toBe("");
  });
});
