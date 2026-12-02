#!/usr/bin/env node
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { RouteSet } from "@blazetrails/actionpack";
import { Trails } from "@blazetrails/trailties";
import { buildOpenapi } from "@blazetrails/trails-tsc";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const check = process.argv.includes("--check");
const routes = new RouteSet();
Trails.application = {
  initialized: () => true,
  reloadRoutesUnlessLoaded: () => false,
  routes: () => routes,
};

const { output, warnings, changes } = await buildOpenapi({
  cwd: root,
  output: "openapi.json",
  client: true,
  check,
});
for (const warning of warnings) console.error(`openapi: ${warning}`);
if (changes !== undefined && changes.length > 0) {
  console.error(`openapi: ${output} or the client differs from the generated output:`);
  for (const change of changes) console.error(`  ${change}`);
  console.error("openapi: run `pnpm --filter @blazetrails/example-homepage openapi` and commit");
  process.exit(1);
}
console.log(
  check ? "openapi: the document and the client are up to date" : `openapi: wrote ${output}`,
);
