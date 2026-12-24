import { describe, expect, it } from "vitest";
import { SchemaDumper, gemVersion } from "@blazetrails/activerecord";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import {
  arVersion,
  connectionClass,
  isMariadb,
  isMysql,
  isSqlite,
  migrate,
  withOption,
} from "./test-helper.js";
import { AddColumnVirtual } from "./migrations/add-column.js";

describe.skipIf(isSqlite())("AlphabetizeSchemaTest", () => {
  it("default", async () => {
    const schema = await dumpSchema();

    const oldOrder = arVersion() === 8.1 && gemVersion().compare(new Gem.Version("8.1.4"))! < 0;
    const expectedColumns = oldOrder
      ? `    t.string("name");
    t.bigint("order_id");
`
      : `    t.string("name");
    t.string("city");
`;
    expect(schema).toMatch(expectedColumns);
  });

  it("enabled", async () => {
    const schema = await withOption("alphabetizeSchema", true, async () => await dumpSchema());

    const expectedColumns = `    t.string("name");
    t.bigint("order_id");
`;
    expect(schema).toMatch(expectedColumns);
  });

  it.skipIf(!isMysql() && !isMariadb())("virtual column", async () => {
    await migrate(AddColumnVirtual);
    const schema = await withOption("alphabetizeSchema", true, async () => await dumpSchema());
    await migrate(AddColumnVirtual, { direction: "down" });
    expect(schema).toMatch("t.virtual");
  });

  async function dumpSchema(): Promise<string> {
    const io = new StringIO();
    await SchemaDumper.dump(connectionClass(), io as never);
    return io.string();
  }
});
