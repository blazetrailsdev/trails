import { File } from "@blazetrails/ruby-compat";
import { ScaffoldControllerGenerator } from "@blazetrails/trailties/generators";

const __dir__ = File.dirname(decodeURIComponent(new URL(import.meta.url).pathname));

ScaffoldControllerGenerator.sourcePaths().push(File.expandPath("templates", __dir__));

ScaffoldControllerGenerator.hookFor("jbuilder", { type: "boolean", default: true });

export { ScaffoldControllerGenerator };
