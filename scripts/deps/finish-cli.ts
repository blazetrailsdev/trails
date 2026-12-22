import { getFs, getPath } from "@blazetrails/ruby-compat/fs-adapter";
import { stdout } from "@blazetrails/ruby-compat/process-adapter";

import { finish } from "./finish.js";
import { ROOT } from "./workspace.js";

for (const [file, text] of await finish()) {
  await getFs().writeFile!(getPath().join(ROOT, file), text);
  stdout.write(`deps:finish: moved ${file}\n`);
}
