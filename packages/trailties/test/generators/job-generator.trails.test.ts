import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { expect, it } from "vitest";
import { Application } from "../../lib/application.js";
import "../../lib/generators.js";
import { Trails } from "../../lib/trails.js";
import "../../lib/test-unit/trailtie.js";
import "../../lib/trailties/active-record.js";

class ParentApp extends Application {}

it("aliases a namespaced parent to the constant its file exports", async () => {
  await ParentApp.instance().loadGenerators();
  Trails.application = ParentApp.instance();
  const { JobGenerator } = await import("../../lib/generators/trails/job/job-generator.js");
  const root = Dir.mktmpdir();
  File.write(File.join(root, "tsconfig.json"), "{}");
  await JobGenerator.start(["sync", "--parent", "Admin::Base"], { destinationRoot: root });
  Trails.application = null;
  const job = File.read(File.join(root, "app/jobs/sync-job.ts"));
  expect(job).toContain('import { Base as AdminBase } from "./admin/base.ts";');
  expect(job).toContain("class SyncJob extends AdminBase");
});

it("describes the job, mailer and model generators from their USAGE files", async () => {
  await ParentApp.instance().loadGenerators();
  const { JobGenerator } = await import("../../lib/generators/trails/job/job-generator.js");
  const { MailerGenerator } =
    await import("../../lib/generators/trails/mailer/mailer-generator.js");
  const { ModelGenerator } = await import("../../lib/generators/trails/model/model-generator.js");
  expect(await JobGenerator.desc()).toMatch(/^Description:\n {4}Generates a new job\./);
  expect(await MailerGenerator.desc()).toMatch(/^Description:\n {4}Generates a new mailer/);
  expect(await ModelGenerator.desc()).toMatch(/^Description:\n {4}Generates a new model\./);
  const { ResourceGenerator } =
    await import("../../lib/generators/trails/resource/resource-generator.js");
  const { ScaffoldGenerator } =
    await import("../../lib/generators/trails/scaffold/scaffold-generator.js");
  expect(await ResourceGenerator.desc()).toMatch(/^Description:\n {4}Generates a new resource/);
  expect(await ScaffoldGenerator.desc()).toMatch(/^Description:\n {4}Scaffolds an entire resource/);
});
