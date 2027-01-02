import { getFs } from "@blazetrails/ruby-compat/fs-adapter";
import { argv, env, stdout } from "@blazetrails/ruby-compat/process-adapter";

import { resolveTasksDir } from "../tasks/resolve-tasks-dir.js";
import { type Plan, renderDryRuns, type Result } from "./dry-runs.js";
import { ROOT } from "./workspace.js";

const [plan, results] = await Promise.all(
  argv.slice(2).map(async (path) => JSON.parse(await getFs().readFile(path, "utf-8"))),
);
const limits = `${await resolveTasksDir(ROOT)}/config/limits.json`;
const { pr_max_loc: ceiling } = JSON.parse(await getFs().readFile(limits, "utf-8"));
if (!Number.isInteger(ceiling)) throw new Error(`${limits} has no pr_max_loc`);
stdout.write(renderDryRuns(plan as Plan, results as Result[], env.RUN_URL!, ceiling));
