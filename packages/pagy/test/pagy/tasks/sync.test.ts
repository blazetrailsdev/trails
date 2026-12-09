import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

import { Task } from "@blazetrails/rake";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { Pagy } from "../../../lib/index.js";
import { useTestCase } from "../../helpers/models.js";

describe("SyncTaskTest Specs", () => {
  useTestCase();

  let destination: string;
  beforeEach(() => {
    destination = fs.mkdtempSync(path.join(os.tmpdir(), "pagy-sync-"));
  });

  afterEach(() => {
    fs.rmSync(destination, { recursive: true, force: true });
    Task.clear();
  });

  it("defines the sync task", () => {
    new Pagy.SyncTask("locales", destination);

    expect(Task.isTaskDefined("pagy:sync:locales")).toBeTruthy();
  });

  it("runs the sync task and copies files", async () => {
    const targets = ["pagy.js", "pagy.min.js"];
    new Pagy.SyncTask("javascript", destination, ...targets);

    await (await Task.get("pagy:sync:javascript")).invoke();

    for (const file of targets) {
      expect(fs.existsSync(path.join(destination, file)), `Expected ${file} to be copied`).toBe(
        true,
      );
    }

    for (const file of ["pagy.mjs"]) {
      expect(
        fs.existsSync(path.join(destination, file)),
        `Did NOT expect ${file} to be copied`,
      ).toBe(false);
    }
  });
});
