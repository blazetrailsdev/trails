import { Base } from "@blazetrails/activerecord";
import type { Included } from "@blazetrails/activesupport";
import { DelegateClass } from "@blazetrails/ruby-compat/delegate";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Flipper } from "../../../lib/flipper.js";
import { ActiveRecord } from "../../../lib/model/active-record.js";

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type -- Ruby `include`; the class/interface merge surfaces the mixin. */
interface User extends Included<typeof ActiveRecord> {}

class User extends Base {
  declare created_at: unknown;
  declare updated_at: unknown;

  static {
    constSet(TopLevel, "User", this);
    include(this, ActiveRecord);
  }
}

class DelegatedUser extends DelegateClass(User) {}

class Admin extends User {}
constSet(TopLevel, "Admin", Admin);

describe("Flipper::Model::ActiveRecord", () => {
  beforeAll(async () => {
    await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
  });

  beforeEach(async () => {
    await (
      await Base.leaseConnection()
    ).execute(`
      CREATE TABLE users (
        id integer PRIMARY KEY,
        name string NOT NULL,
        age integer,
        is_confirmed boolean,
        created_at datetime NOT NULL,
        updated_at datetime NOT NULL
      )
    `);
  });

  afterEach(async () => {
    await (await Base.leaseConnection()).execute("DROP table IF EXISTS `users`");
  });

  it("doesn't warn for to_ary", async () => {
    const user = await User.createBang({ name: "Test" });
    await Flipper.isEnabled("something", new DelegatedUser(user));
  });

  describe("flipper_id", () => {
    it("returns class name and id", () => {
      expect(new User({ id: 1 }).flipperId()).toEqual("User;1");
    });

    it("uses base class name", () => {
      expect(new Admin({ id: 2 }).flipperId()).toEqual("User;2");
    });
  });

  describe("flipper_properties", () => {
    let subject: User;

    beforeEach(async () => {
      subject = await User.createBang({ name: "Test", age: 22, is_confirmed: true });
    });

    it("includes all attributes", () => {
      expect(subject.flipperProperties()).toEqual({
        type: "User",
        id: subject.id,
        name: "Test",
        age: 22,
        is_confirmed: true,
        created_at: subject.created_at,
        updated_at: subject.updated_at,
      });
    });
  });
});
