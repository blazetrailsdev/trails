import { Base, Migration } from "@blazetrails/activerecord";
import { PendingMigrationError } from "@blazetrails/activerecord/migration";
import { env, stdout } from "@blazetrails/ruby-compat/process-adapter";
import { exit } from "@blazetrails/ruby-compat/process-adapter";
import { Trails } from "../trails.js";

/** @inventedArm if — PERMANENT */
try {
  if (env.TRAILS_TEST_PARALLELIZE_WITH == null) await Migration.maintainTestSchemaBang();
} catch (e) {
  if (!(e instanceof PendingMigrationError)) throw e;
  stdout.write(`${e.toString().trim()}\n`);
  exit(1);
}

if (Trails.configuration!.eagerLoad) {
  for (const model of Base.descendants) {
    if (!model.abstractClass && (await model.tableExists())) await model.loadSchema();
  }
}
