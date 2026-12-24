import { Base, Migration, MigrationContext } from "@blazetrails/activerecord";
import { Logger } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { fixtures } from "../../../activerecord/test/support/use-fixtures.js";

Migration.verbose = false;
Base.logger = new Logger(null);

await new MigrationContext(
  File.expandPath("../trails-app/db/migrate", import.meta.dirname),
).migrate();

export function useTransactionalTests(): void {
  fixtures({});
}
