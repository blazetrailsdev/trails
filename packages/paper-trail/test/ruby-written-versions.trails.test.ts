import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import "./spec-helper.js";
import { Value } from "@blazetrails/activerecord/type/time.js";
import { Base, setYamlColumnPermittedClasses } from "@blazetrails/activerecord";
import { TimeWithZone } from "@blazetrails/activesupport";
import { Time } from "@blazetrails/date";
import { PaperTrail } from "@blazetrails/paper-trail";
import { BigDecimal } from "@blazetrails/ruby-compat/big-decimal";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { YAML } from "@blazetrails/ruby-compat/yaml";
import { Animal, Dog, Widget } from "./dummy-app/app/models.js";
import { YAML_COLUMN_PERMITTED_CLASSES } from "./dummy-app/config/application.js";
import { isMysql, isPostgres } from "./dummy-app/config/database.js";

const { Version } = PaperTrail;
const fixtures = File.expandPath("fixtures/ruby-written", import.meta.dirname);

interface Expected {
  versions: {
    id: number;
    event: string;
    whodunnit: string | null;
    item_type: string;
    item_subtype: string | null;
    changeset: Record<string, unknown>;
    reified: { class: string; attributes: Record<string, unknown> } | null;
  }[];
  queries: { attributes: Record<string, unknown>; ids: number[] }[];
}

const expected = JSON.parse(File.read(File.join(fixtures, "expected.json"))) as Expected;

const FLOATS = ["a_float"];

function plain(value: unknown, key?: string): unknown {
  if (value instanceof Value) return { class: "ActiveRecord::Type::Time::Value" };
  if (Array.isArray(value)) return value.map((item) => plain(item, key));
  if (value instanceof BigDecimal) return { decimal: value.toString("F") };
  if (value instanceof Temporal.PlainDate) return { date: value.toString() };
  if (value instanceof Time || value instanceof TimeWithZone) {
    return { time: value.utc().strftime("%Y-%m-%dT%H:%M:%S.%6NZ") };
  }
  if (value != null && FLOATS.includes(key!)) return { float: Number(value) };
  return value;
}

const plainEntries = (entries: Iterable<[string, unknown]>) =>
  Object.fromEntries([...entries].map(([k, v]) => [k, plain(v, k)]));

function revive(attributes: Record<string, unknown>): Record<string, unknown> {
  const float = attributes.a_float as { float: number } | undefined;
  return float === undefined ? attributes : { ...attributes, a_float: new Number(float.float) };
}

describe.runIf(!isPostgres() && !isMysql())("versions written by Ruby's paper_trail", () => {
  let directory: string;

  async function resetSchemas(): Promise<void> {
    for (const klass of [Version, Widget, Animal, Dog]) {
      await klass.resetColumnInformation();
      await klass.loadSchema();
    }
  }

  beforeAll(async () => {
    directory = Dir.mktmpdir();
    const database = File.join(directory, "versions.sqlite3");
    FileUtils.cp(File.join(fixtures, "versions.sqlite3"), database);
    await Base.establishConnection({ adapter: "sqlite3", database });
    await resetSchemas();
  });

  afterEach(() => {
    setYamlColumnPermittedClasses([...YAML_COLUMN_PERMITTED_CLASSES]);
  });

  afterAll(async () => {
    await Base.establishConnection();
    await resetSchemas();
    FileUtils.rmRf(directory);
  });

  for (const { id, ...row } of expected.versions) {
    it(`reads version ${id}, a ${row.event} of ${row.item_type}, as Ruby does`, async () => {
      const version = await Version.find(id);
      expect(version.event).toBe(row.event);
      expect(version.whodunnit).toBe(row.whodunnit);
      expect(version.item_subtype ?? null).toBe(row.item_subtype);
      expect(plainEntries((await version.changeset())!.entries() as never)).toEqual(row.changeset);
      const reified = await version.reify();
      expect(
        reified && {
          class: rbModName(reified.constructor),
          attributes: plainEntries(Object.entries(reified.attributes)),
        },
      ).toEqual(row.reified);
    });
  }

  for (const { attributes, ids } of expected.queries) {
    it(`finds the versions Ruby finds for ${JSON.stringify(attributes)}`, async () => {
      expect(await Version.whereObject(revive(attributes)).order("id").pluck("id")).toEqual(ids);
    });
  }

  it("raises DisallowedClass when no class is permitted", async () => {
    setYamlColumnPermittedClasses([]);
    const version = await Version.find(2);
    await expect(version.reify()).rejects.toThrow(YAML.DisallowedClass);
  });
});
