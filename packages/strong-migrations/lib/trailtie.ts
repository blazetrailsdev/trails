import "./constants.trailtie.generated.js";
import "@blazetrails/trailties/trailties/active-record";
import { File } from "@blazetrails/ruby-compat/file";
import { rbFLoad } from "@blazetrails/ruby-compat/load";
import { Trailtie as TrailsTrailtie } from "@blazetrails/trailties/trailtie";
import "./index.js";

export class Trailtie extends TrailsTrailtie {
  static {
    TrailsTrailtie.register(this);

    this.rakeTasks(async () => {
      await rbFLoad(File.join(import.meta.dirname, `tasks${File.extname(import.meta.filename)}`));
    });
  }
}
