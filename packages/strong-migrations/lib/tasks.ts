import { Base } from "@blazetrails/activerecord";
import { DSL } from "@blazetrails/rake";
import { block } from "@blazetrails/ruby-compat/hash";
import { Logger } from "@blazetrails/ruby-compat/logger";
import { StrongMigrations } from "./index.js";

DSL.namespace("strong-migrations", () => {
  DSL.task(
    "alphabetize-columns",
    block(() => {
      process.stderr.write("Dumping schema\n");
      Base.logger!.level = Logger.INFO;

      StrongMigrations.alphabetizeSchema = true;
    }),
  );
});
