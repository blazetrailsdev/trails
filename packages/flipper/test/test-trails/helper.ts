import { Migration, MigrationProxy } from "@blazetrails/activerecord";
import { camelize } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";

export { silence } from "../support/spec-helpers.js";

export async function runMigrationFile(file: string, direction: "up" | "down"): Promise<void> {
  const [, version, name] = Migration.MigrationFilenameRegexp.exec(File.basename(file))!;
  await new MigrationProxy(camelize(name), Number(version), file, "").migrate(direction);
}
