import "../../test-helper.js";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ControllerGenerator } from "../../../lib/generators/inertia-templates/controller/controller-generator.js";

describe("InertiaTemplates::Generators::ControllerGenerator", () => {
  let destinationRoot: string;

  beforeEach(() => {
    destinationRoot = Dir.mktmpdir();
  });

  afterEach(() => {
    FileUtils.rmRf(destinationRoot);
  });

  const runGenerator = (args: string[]) =>
    capture("stdout", () => ControllerGenerator.start(args, { destinationRoot }));

  it("generates view filenames that match action names for nested controllers", async () => {
    await runGenerator([
      "Admin::Tickets",
      "index",
      "showDetails",
      "--frontend-framework=react",
      "--typescript",
    ]);

    const viewsPath = File.join(destinationRoot, "app/frontend/pages/admin/tickets");
    expect(Dir.children(viewsPath).sort()).toEqual(["index.tsx", "show-details.tsx"]);
  });

  it("does not pluralize the view directory for singular controllers", async () => {
    await runGenerator(["Ticket", "show", "--frontend-framework=react", "--typescript"]);

    const viewsPath = File.join(destinationRoot, "app/frontend/pages/ticket");
    expect(Dir.children(viewsPath)).toEqual(["show.tsx"]);
  });
});
