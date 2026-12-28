#!/usr/bin/env node
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { typecheck } from "@blazetrails/activerecord-cli/tsc";
import { buildViews } from "@blazetrails/trails-tsc";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const expected = JSON.parse(fs.readFileSync(path.join(root, "hero/errors.json"), "utf8"));
const controller = "app/controllers/posts-controller.ts";
const view = "app/views/post-mailer/published.html.tse";
const frontend = "app/javascript/feed.ts";

async function compile(name, edits) {
  const scratch = path.join(root, `.hero-check-${name}`);
  fs.rmSync(scratch, { recursive: true, force: true });
  let out;
  try {
    fs.mkdirSync(scratch);
    fs.cpSync(path.join(root, "app"), path.join(scratch, "app"), { recursive: true });
    for (const [from, to] of edits) fs.copyFileSync(path.join(root, from), path.join(scratch, to));
    fs.writeFileSync(
      path.join(scratch, "tsconfig.json"),
      JSON.stringify({ extends: "../tsconfig.json", include: ["app", "gen"] }),
    );
    process.chdir(scratch);
    await buildViews({ cwd: scratch, viewsDir: "app/views", outDir: "gen" });
    ({ output: out } = await typecheck({
      configPath: path.join(scratch, "tsconfig.json"),
      noEmit: true,
      pretty: false,
    }));
  } finally {
    process.chdir(root);
    fs.rmSync(scratch, { recursive: true, force: true });
  }
  const errors = [];
  for (const line of out.split("\n")) {
    if (/^.+?\(\d+,\d+\): /.test(line)) errors.push(line);
    else if (/^\s+\S/.test(line) && errors.length > 0 && !/^\s+in </.test(line)) {
      errors[errors.length - 1] += `\n${line}`;
    }
  }
  return errors;
}

const unedited = await compile("unedited", []);
if (unedited.length > 0) {
  console.error(`check-hero: the unedited app does not typecheck:\n  ${unedited.join("\n  ")}`);
  process.exit(1);
}

const typescript = await compile("typescript", [
  ["hero/posts-controller.ts", controller],
  ["hero/feed.ts", frontend],
]);
const runs = {
  [controller]: typescript,
  [frontend]: typescript,
  [view]: await compile("view", [["hero/published.html.tse", view]]),
};

let failed = false;
for (const [file, error] of Object.entries(expected)) {
  if (!runs[file].includes(error)) {
    console.error(
      `check-hero: ${file} did not report\n  ${error}\ngot:\n  ${runs[file].join("\n  ")}`,
    );
    failed = true;
  }
}
if (failed) process.exit(1);
console.log("check-hero: every hero error matches the compiler");
