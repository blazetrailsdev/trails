import { stdout } from "@blazetrails/ruby-compat/process-adapter";

import { collect, render } from "./drift.js";

stdout.write(render(await collect()));
