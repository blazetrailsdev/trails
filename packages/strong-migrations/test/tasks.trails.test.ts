import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Base, SchemaDumper } from "@blazetrails/activerecord";
import { Logger } from "@blazetrails/activesupport";
import { Application, Rake } from "@blazetrails/rake";
import { File } from "@blazetrails/ruby-compat/file";
import { rbFLoad } from "@blazetrails/ruby-compat/load";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { StrongMigrations, connectionClass } from "./test-helper.js";

async function columnLines(): Promise<string[]> {
  const io = new StringIO();
  await SchemaDumper.dump(connectionClass(), io as never);
  const users = io.string().split('createTable("users"')[1].split("\n  });")[0];
  return users.split("\n").filter((line) => /^ +t\.\w+\("/.test(line) && !/t\.index/.test(line));
}

const nameOf = (line: string) => /\("(\w+)"/.exec(line)![1];

describe("strong-migrations:alphabetize-columns", () => {
  const { application } = Rake;
  const { logger } = Base;

  beforeEach(async () => {
    Rake.application = new Application();
    Base.logger = new Logger(new StringIO());
    await rbFLoad(File.expandPath("../lib/tasks.ts", import.meta.dirname));
  });

  afterEach(() => {
    Rake.application = application;
    Base.logger = logger;
    StrongMigrations.alphabetizeSchema = false;
    vi.restoreAllMocks();
  });

  it("orders each table's columns and changes nothing else", async () => {
    const stderr = vi.spyOn(process.stderr, "write").mockReturnValue(true);
    const before = await columnLines();
    await (await Rake.application!.get("strong-migrations:alphabetize-columns")).invoke();
    expect(stderr).toHaveBeenCalledWith("Dumping schema\n");
    const after = await columnLines();
    expect(after).not.toEqual(before);
    expect([...after].sort()).toEqual([...before].sort());
    expect(after.map(nameOf)).toEqual(before.map(nameOf).sort());
  });
});
