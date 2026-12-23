import { getFs } from "@blazetrails/ruby-compat/fs-adapter";
import { argv, env, stdout } from "@blazetrails/ruby-compat/process-adapter";

import { type Plan, renderDryRuns, type Result } from "./dry-runs.js";

const [plan, results] = await Promise.all(
  argv.slice(2).map(async (path) => JSON.parse(await getFs().readFile(path, "utf-8"))),
);
stdout.write(renderDryRuns(plan as Plan, results as Result[], env.RUN_URL!));
