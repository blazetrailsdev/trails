import "@blazetrails/aasm";
import { Base } from "@blazetrails/activerecord";
import { createArTrailsProgram, getPreEmitDiagnostics } from "@blazetrails/activerecord-cli/tsc";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Application, Trails } from "@blazetrails/trailties";
import "@blazetrails/trailties/generators";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import "@blazetrails/trailties/trailties/active-record";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

class AasmHookApp extends Application {}
class AasmHookTest extends TestCase {}
AasmHookTest.destination(File.expandPath("../../tmp/aasm-generator", import.meta.dirname));
registerSpecType(/^AASM::Generators::AASMGenerator$/, AasmHookTest);

const APPLICATION_RECORD = `import { Base } from "@blazetrails/activerecord";

export class ApplicationRecord extends Base {
  static {
    this.abstractClass = true;
  }
}
`;

let t: TestCase;

describe("AASM::Generators::AASMGenerator", () => {
  beforeEach(async (context) => {
    t = context.testCase as TestCase;
    Trails.application = AasmHookApp.instance();
    await Trails.application.loadGenerators();
    AasmHookTest.tests(await Trails.Generators!.findByNamespace("aasm"));
    t.prepareDestination();
    File.write(File.join(t.destinationRoot, "tsconfig.json"), "{}");
    Base.configurations({ [String(Trails.env)]: { adapter: "sqlite3", database: ":memory:" } });
  });

  afterAll(() => {
    FileUtils.rmRf(t.destinationRoot);
  });

  it("an application finds the generator by its name", async () => {
    const generator = await Trails.Generators!.findByNamespace("aasm");
    expect(generator?.name).toBe("AASM::Generators::AASMGenerator");
  });

  it("passes the name and column to the Active Record generator", async () => {
    await t.runGenerator(["job", "stage"]);
    await t.assertFile(
      "app/models/job.ts",
      `import { AASM } from "@blazetrails/aasm";
import { include } from "@blazetrails/activesupport";
import { ApplicationRecord } from "./application-record.ts";

export class Job extends ApplicationRecord {
  static {
    include(this, AASM);

    this.aasm({ column: "stage" }, (aasm) => {
    });
  }
}
`,
    );
  });

  it("adds only the imports a model lacks", async () => {
    await t.runGenerator(["job"]);
    const model = File.join(t.destinationRoot, "app/models/job.ts");
    File.write(
      model,
      `import {
  include,
  type Included,
} from "@blazetrails/activesupport";
import { ApplicationRecord } from "./application-record.ts";

export class Job extends ApplicationRecord {
}
`,
    );
    await t.runGenerator(["job", "stage"]);
    const source = File.read(model);
    expect(source.match(/\binclude,/g)).toHaveLength(1);
    expect(source).not.toContain("import { include }");
    expect(source.startsWith('import { AASM } from "@blazetrails/aasm";\n')).toBe(true);
  });

  it("generates a model and migrations that type-check", async () => {
    await t.runGenerator(["job"]);
    await t.runGenerator(["job", "stage"]);
    const root = t.destinationRoot;
    File.write(File.join(root, "app/models/application-record.ts"), APPLICATION_RECORD);
    File.write(File.join(root, "app/models/control.ts"), "export const control: string = 1;\n");
    File.write(
      File.join(root, "tsconfig.json"),
      JSON.stringify({
        extends: File.expandPath("../../../../tsconfig.json", import.meta.dirname),
        compilerOptions: {
          noEmit: true,
          composite: false,
          incremental: false,
          allowImportingTsExtensions: true,
          types: ["node"],
          typeRoots: [File.expandPath("../../node_modules/@types", import.meta.dirname)],
        },
        include: ["app/**/*.ts", "db/**/*.ts"],
      }),
    );
    const { program } = createArTrailsProgram(File.join(root, "tsconfig.json"), {
      schemaColumnsByTable: { jobs: { aasm_state: "string", stage: "string" } },
    });
    const files = program.getSourceFileNames().filter((name) => name.startsWith(root));
    expect(files).toHaveLength(5);
    expect(getPreEmitDiagnostics(program).map((d) => [File.basename(d.fileName!), d.code])).toEqual(
      [["control.ts", 2322]],
    );
  });

  it("generates a model and migrations that run", async () => {
    await t.runGenerator(["job"]);
    await t.runGenerator(["job", "stage"]);
    File.write(
      File.join(t.destinationRoot, "app/models/application-record.ts"),
      APPLICATION_RECORD,
    );
    const load = (path: string) => import(File.join(t.destinationRoot, path));
    const migration = (name: string) =>
      Dir.glob(File.join(t.destinationRoot, `db/migrate/*_${name}.ts`))[0];

    await Base.establishConnection({ adapter: "sqlite3", database: ":memory:" });
    try {
      const { AasmCreateJobs } = await import(migration("aasm_create_jobs"));
      const { AddStageToJobs } = await import(migration("add_stage_to_jobs"));
      await new AasmCreateJobs().migrate("up");
      await new AddStageToJobs().migrate("up");
      const { Job } = await load("app/models/job.ts");
      await Job.loadSchema();
      expect(Job.columnNames()).toEqual(expect.arrayContaining(["aasm_state", "stage"]));
      expect(Job.aasm().stateMachine).not.toBeNull();
    } finally {
      await Base.removeConnection();
    }
  });
});
