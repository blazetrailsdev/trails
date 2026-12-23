import { getFs } from "@blazetrails/ruby-compat/fs-adapter";
import { argv, stdout } from "@blazetrails/ruby-compat/process-adapter";

import { collect, render } from "./drift.js";
import { committedResults, planDryRuns, type Result } from "./dry-runs.js";

const report = await collect();
stdout.write(render(report));

/** `--plan <out> <earlier>`: also writes the week's dry runs, given the earlier runs' results. */
const [flag, out, earlier] = argv.slice(2);
if (flag === "--plan") {
  const results = JSON.parse(await getFs().readFile(earlier, "utf-8")) as Result[];
  const known = [...(await committedResults(report.sources)), ...results];
  await getFs().writeFile!(out, JSON.stringify(planDryRuns(report.sources, known)));
}
