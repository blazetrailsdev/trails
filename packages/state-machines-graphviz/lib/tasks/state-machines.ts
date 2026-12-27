import { DSL, Task } from "@blazetrails/rake";
import { block } from "@blazetrails/ruby-compat/hash";
import { STDOUT } from "@blazetrails/ruby-compat/io";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { Graphviz } from "../graphviz.js";

await DSL.namespace("state-machines", () => {
  DSL.desc(
    "Draws state machines using GraphViz (options: CLASS=User,Vehicle; FILE=user.ts,vehicle.ts " +
      "[not required in Trails]; TARGET=doc/state-machines; FONT=Arial; FORMAT=png; ORIENTATION=portrait; " +
      "HUMAN_NAMES=true)",
  );
  DSL.task(
    "draw",
    block(async () => {
      const options: NonNullable<Parameters<typeof Graphviz.draw>[1]> = {};
      if (ENV.FILE !== undefined) options.file = ENV.FILE;
      if (ENV.TARGET !== undefined) options.path = ENV.TARGET;
      if (ENV.FORMAT !== undefined) options.format = ENV.FORMAT;
      if (ENV.FONT !== undefined) options.font = ENV.FONT;
      if (ENV.ORIENTATION !== undefined) options.orientation = ENV.ORIENTATION;
      if (ENV.HUMAN_NAMES !== undefined) options.humanNames = ENV.HUMAN_NAMES === "true";

      if (TopLevel.Trails !== undefined) {
        if (options.file !== undefined) {
          STDOUT.puts("Files are automatically loaded in Trails; ignoring FILE option");
          delete options.file;
        }
        await (await Task.get("environment")).invoke();
      }

      await Graphviz.draw(ENV.CLASS ?? null, options);
    }),
  );
});
