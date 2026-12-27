import { DSL } from "@blazetrails/rake";
import { File } from "@blazetrails/ruby-compat/file";
import { block } from "@blazetrails/ruby-compat/hash";
import { rbFSystem } from "@blazetrails/ruby-compat/kernel-system";
import { RbConfig } from "@blazetrails/ruby-compat/rb-config";

DSL.namespace("kredis", () => {
  DSL.desc("Install kredis");
  DSL.task(
    "install",
    block(async () => {
      await rbFSystem(
        RbConfig.ruby(),
        "./bin/trails",
        "app:template",
        `LOCATION=${File.expandPath(`../../install/install${File.extname(import.meta.filename)}`, import.meta.dirname)}`,
      );
    }),
  );
});
