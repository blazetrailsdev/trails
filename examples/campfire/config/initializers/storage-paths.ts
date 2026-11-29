import { FileUtils } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";

Trails.application.config.afterInitialize(async () => {
  for (const dir of ["db", "files"]) {
    await FileUtils.mkdirP(Trails.root()!.join("storage", dir).toString());
  }
});
