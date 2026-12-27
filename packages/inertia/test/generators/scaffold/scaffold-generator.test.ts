import "../../test-helper.js";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ScaffoldGenerator } from "../../../lib/generators/inertia-templates/scaffold/scaffold-generator.js";

describe("InertiaTemplates::Generators::ScaffoldGenerator", () => {
  let destinationRoot: string;

  beforeEach(() => {
    destinationRoot = Dir.mktmpdir();
  });

  afterEach(() => {
    FileUtils.rmRf(destinationRoot);
  });

  const runGenerator = (args: string[]) =>
    capture("stdout", () => ScaffoldGenerator.start(args, { destinationRoot }));

  it("generates views under the pluralized controller path", async () => {
    await runGenerator(["Ticket", "name:string", "--frontend-framework=react", "--typescript"]);

    const viewsPath = File.join(destinationRoot, "app/frontend/pages/tickets");
    expect(Dir.children(viewsPath).sort()).toEqual(
      ["index.tsx", "edit.tsx", "show.tsx", "new.tsx", "form.tsx", "ticket.tsx", "types.ts"].sort(),
    );
  });
});
