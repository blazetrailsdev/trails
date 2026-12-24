import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { StrongMigrations } from "@blazetrails/strong-migrations";
import { assertRaises, migrate, type MigrationClass } from "../test-helper.js";
import { temporaryDirectory } from "./type-check.js";

const HEADER = `import { Base, Migration } from "@blazetrails/activerecord";
import "@blazetrails/strong-migrations";

class ApplicationRecord extends Base {
  static {
    this.abstractClass = true;
  }
}
`;

const USER = "class User extends ApplicationRecord {}\n";

export async function codeSample(
  migration: MigrationClass,
  key: string,
  options: { direction?: "up" | "down" } = {},
): Promise<string> {
  const error = await assertRaises(StrongMigrations.UnsafeMigration, () =>
    migrate(migration, options),
  );
  const firstLine = StrongMigrations.errorMessages[key].split("\n")[0].replace(/%\{\w+\}.*/s, "");
  if (!error.message.includes(`===\n\n${firstLine}`)) {
    throw new Error(`expected the ${key} message, got:${error.message}`);
  }
  return cutSample(error.message);
}

export function cutSample(message: string): string {
  const classes = message.match(/^export class [\s\S]*?^\}$/gm);
  if (classes === null) throw new Error(`no migration class in:${message}`);
  const user = message.includes("export class User ") ? "" : USER;
  return `${HEADER}${user}\n${classes.join("\n\n")}\n`;
}

export async function runSample(code: string): Promise<string[]> {
  const directory = temporaryDirectory();
  const ran: string[] = [];
  try {
    const file = join(directory, "sample.ts");
    writeFileSync(file, code);
    const exports = (await import(pathToFileURL(file).href)) as Record<string, MigrationClass>;
    for (const [, name] of code.matchAll(/^export class (\w+) extends Migration/gm)) {
      await migrate(exports[name]);
      ran.push(name);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
  return ran;
}
