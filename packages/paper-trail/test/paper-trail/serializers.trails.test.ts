import { afterEach, describe, expect, it } from "vitest";
import { useTransactionalFixtures } from "../spec-helper.js";
import { setYamlColumnPermittedClasses } from "@blazetrails/activerecord";
import { Data } from "@blazetrails/activerecord/connection-adapters/postgresql/oid/array.js";
import { constantize } from "@blazetrails/activesupport";
import { Date as RubyDate } from "@blazetrails/date";
import { PaperTrail } from "@blazetrails/paper-trail";
import { YAML as RubyYAML } from "@blazetrails/ruby-compat/yaml";
import { PostgresUser, Widget } from "../dummy-app/app/models.js";
import { YAML_COLUMN_PERMITTED_CLASSES } from "../dummy-app/config/application.js";
import { isPostgres } from "../dummy-app/config/database.js";
import { timeCurrent, timeZoneLocal } from "../support/time.js";

describe("Serializers", { meta: { versioning: true } }, () => {
  useTransactionalFixtures();

  afterEach(() => {
    PaperTrail.serializer = PaperTrail.Serializers.YAML;
    setYamlColumnPermittedClasses([...YAML_COLUMN_PERMITTED_CLASSES]);
  });

  const values = () => ({
    name: "true",
    a_text: "null",
    an_integer: 7,
    a_float: 2,
    a_decimal: "12.5",
    a_datetime: timeZoneLocal(2026, 1, 2, 3, 4, 5),
    a_time: timeZoneLocal(2000, 1, 1, 6, 7, 8),
    a_date: new RubyDate(2026, 1, 2),
    a_boolean: false,
  });

  for (const name of ["YAML", "JSON"] as const) {
    it(`round-trips one value of each column type through ${name}`, async () => {
      PaperTrail.serializer = PaperTrail.Serializers[name];
      const widget = await Widget.create(values());
      const before = await Widget.find(widget.id);
      await widget.update({ name: "x", a_text: null, a_float: 3.5, a_decimal: 1, a_date: null });
      const reified = (await (await widget.versions.last())!.reify()) as Widget;
      for (const column of Object.keys(values()) as (keyof ReturnType<typeof values>)[]) {
        expect(reified[column]).toEqualRuby(before[column]);
        expect(reified[column]).not.toBeNull();
      }
    });
  }

  it("writes a whole float with its fraction", async () => {
    const widget = await Widget.create({ a_float: 2 });
    await widget.update({ name: "x" });
    expect((await widget.versions.last())!.object).toContain("a_float: 2.0\n");
  });

  it("raises DisallowedClass for a class that is not permitted", async () => {
    const widget = await Widget.create({ name: "a" });
    await widget.update({ name: "b" });
    const version = (await widget.versions.last())!;
    setYamlColumnPermittedClasses([]);
    await expect(version.reify()).rejects.toThrow(RubyYAML.DisallowedClass);
  });

  it.runIf(isPostgres())("round-trips a PostgreSQL array with nulls and nesting", async () => {
    const user = await PostgresUser.create({
      name: "a",
      post_ids: [1, null, 3],
    });
    await user.update({ post_ids: [] });
    const reified = (await (await user.versions.last())!.reify()) as PostgresUser;
    expect(reified.post_ids).toEqual([1, null, 3]);
    await user.update({
      post_ids: [
        [1, 2],
        [3, null],
      ] as never,
    });
    await user.update({ post_ids: [] });
    expect(((await (await user.versions.last())!.reify()) as PostgresUser).post_ids).toEqual([
      [1, 2],
      [3, null],
    ]);
  });

  it.runIf(isPostgres())(
    "restores a PostgreSQL array of times once Data is permitted",
    async () => {
      const time = timeCurrent();
      await PostgresUser.loadSchema();
      const user = await PostgresUser.createBang({ name: "a", login_times: [time] });
      await user.updateBang({ name: "b" });
      const version = (await user.versions.last())!;
      expect([...(await version.changeset())!.keys()]).toEqual(["name", "updated_at"]);
      await expect(version.reify()).rejects.toThrow(/OID::Array::Data/);
      setYamlColumnPermittedClasses([
        ...YAML_COLUMN_PERMITTED_CLASSES,
        Data,
        constantize("PG::TextEncoder::Array"),
      ]);
      const reified = (await version.reify()) as PostgresUser;
      expect(reified.login_times).toEqualRuby([time]);
    },
  );
});
