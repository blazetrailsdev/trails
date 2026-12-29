import { resolveAutoImports } from "../../lib/type-virtualization/auto-import.js";
import { describe, expect, test } from "vitest";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import {
  classKey,
  collectBaseDescendants,
} from "../../lib/type-virtualization/transitive-extends-walker.js";
import {
  createArSolutionBuilder,
  createArTrailsProgram,
} from "../../lib/tsc-wrapper/ar-program.js";

describe("collectBaseDescendants", () => {
  test("skips ActiveJob's Base and records superclasses of models", () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "walker-")));
    const write = (file: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), text);
    };
    write(
      "tsconfig.json",
      JSON.stringify({ compilerOptions: { module: "nodenext", noEmit: true }, include: ["*.ts"] }),
    );
    write(
      "node_modules/@blazetrails/activejob/package.json",
      JSON.stringify({ name: "@blazetrails/activejob", types: "index.d.ts" }),
    );
    write("node_modules/@blazetrails/activejob/index.d.ts", "export declare class Base {}\n");
    write(
      "job.ts",
      `import { Base } from "@blazetrails/activejob";\nexport class ApplicationJob extends Base {}\nexport class SyncJob extends ApplicationJob {}\n`,
    );
    write(
      "node_modules/@blazetrails/activerecord/package.json",
      JSON.stringify({ name: "@blazetrails/activerecord", types: "dist/index.d.ts" }),
    );
    write(
      "node_modules/@blazetrails/activerecord/dist/base.d.ts",
      "export declare class Base {}\n",
    );
    write(
      "node_modules/@blazetrails/activerecord/dist/index.d.ts",
      'export { Base } from "./base.js";\n',
    );
    write(
      "model.ts",
      `import { Base } from "@blazetrails/activerecord";\nexport class Record extends Base {}\nexport class Post extends Record {}\n`,
    );
    write("plain.ts", `class Base {}\nexport class Plain extends Base {}\n`);
    const { superKeys } = collectBaseDescendants(path.join(dir, "tsconfig.json"));
    const job = path.join(dir, "job.ts");
    expect(superKeys.has(classKey(job, "ApplicationJob"))).toBe(false);
    expect(superKeys.has(classKey(job, "SyncJob"))).toBe(false);
    expect(superKeys.has(classKey(path.join(dir, "plain.ts"), "Plain"))).toBe(false);
    const model = path.join(dir, "model.ts");
    expect(superKeys.get(classKey(model, "Post"))).toBe(classKey(model, "Record"));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test("keys same-named intermediates by file, so each keeps its own parent", () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "walker-")));
    const write = (file: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), text);
    };
    write(
      "node_modules/@blazetrails/activerecord/package.json",
      JSON.stringify({ name: "@blazetrails/activerecord", types: "dist/index.d.ts" }),
    );
    write(
      "node_modules/@blazetrails/activerecord/dist/base.d.ts",
      "export declare class Base {}\n",
    );
    write(
      "node_modules/@blazetrails/activerecord/dist/index.d.ts",
      'export { Base } from "./base.js";\n',
    );
    write(
      "tsconfig.json",
      JSON.stringify({ compilerOptions: { module: "nodenext", noEmit: true }, include: ["*.ts"] }),
    );
    write(
      "base.ts",
      `import { Base } from "@blazetrails/activerecord";\nexport class Hub extends Base {}\nexport class Stats extends Base {}\n`,
    );
    write(
      "a.ts",
      `import { Hub } from "./base.js";\nexport class Record extends Hub {}\nexport class A extends Record {}\n`,
    );
    write(
      "default.ts",
      `import { Hub } from "./base.js";\nexport default class Post extends Hub {}\n`,
    );
    write(
      "separate.ts",
      `import { Hub } from "./base.js";\nclass Tag extends Hub {}\nexport default Tag;\n`,
    );
    write(
      "b.ts",
      `import { Stats } from "./base.js";\nexport class Record extends Stats {}\nexport class B extends Record {}\n`,
    );
    const { superKeys, modelRegistry, defaultModels } = collectBaseDescendants(
      path.join(dir, "tsconfig.json"),
    );
    const file = (f: string) => path.join(dir, f);
    expect(modelRegistry.get(classKey(file("default.ts"), "Post"))).toBe(file("default.ts"));
    expect([...defaultModels].sort()).toEqual([
      classKey(file("default.ts"), "Post"),
      classKey(file("separate.ts"), "Tag"),
    ]);
    const source =
      'export class C extends Hub {\n  static {\n    this.belongsTo("post");\n    this.hasMany("tags");\n  }\n}\n';
    expect(
      resolveAutoImports(
        source,
        file("c.ts"),
        modelRegistry,
        { isModelClass: () => true },
        defaultModels,
      ),
    ).toEqual(['import type Post from "./default.js";', 'import type Tag from "./separate.js";']);
    expect(superKeys.get(classKey(file("a.ts"), "Record"))).toBe(classKey(file("base.ts"), "Hub"));
    expect(superKeys.get(classKey(file("default.ts"), "Post"))).toBe(
      classKey(file("base.ts"), "Hub"),
    );
    expect(superKeys.get(classKey(file("b.ts"), "Record"))).toBe(
      classKey(file("base.ts"), "Stats"),
    );
    expect(superKeys.get(classKey(file("b.ts"), "B"))).toBe(classKey(file("b.ts"), "Record"));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test("keeps a model Base that another framework package augments", () => {
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "walker-")));
    const write = (file: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
      fs.writeFileSync(path.join(dir, file), text);
    };
    write(
      "tsconfig.json",
      JSON.stringify({ compilerOptions: { module: "nodenext", noEmit: true }, include: ["*.ts"] }),
    );
    write(
      "node_modules/@blazetrails/activerecord/package.json",
      JSON.stringify({ name: "@blazetrails/activerecord", types: "dist/index.d.ts" }),
    );
    write(
      "node_modules/@blazetrails/activerecord/dist/base.d.ts",
      "export declare class Base {}\n",
    );
    write(
      "node_modules/@blazetrails/activerecord/dist/index.d.ts",
      'export { Base } from "./base.js";\n',
    );
    write(
      "node_modules/@blazetrails/actiontext/package.json",
      JSON.stringify({ name: "@blazetrails/actiontext", types: "index.d.ts" }),
    );
    write(
      "node_modules/@blazetrails/actiontext/index.d.ts",
      `declare module "@blazetrails/activerecord" {\n  interface Base {\n    richTextNames(): string[];\n  }\n}\nexport {};\n`,
    );
    write(
      "model.ts",
      `import "@blazetrails/actiontext";\nimport { Base } from "@blazetrails/activerecord";\nexport class Post extends Base {}\n`,
    );
    const { superKeys } = collectBaseDescendants(path.join(dir, "tsconfig.json"));
    expect(superKeys.has(classKey(path.join(dir, "model.ts"), "Post"))).toBe(true);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  test("virtualizes only the model beside a controller, a job and a mailer, through a symlinked root", () => {
    const real = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "walker-")));
    const dir = `${real}-link`;
    fs.symlinkSync(real, dir);
    const write = (file: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(real, file)), { recursive: true });
      fs.writeFileSync(path.join(real, file), text);
    };
    write(
      "tsconfig.json",
      JSON.stringify({
        compilerOptions: { module: "nodenext", noEmit: true, types: [] },
        include: ["app/**/*.ts"],
      }),
    );
    const stub = (name: string, types: string) => {
      write(
        `node_modules/@blazetrails/${name}/package.json`,
        JSON.stringify({ name: `@blazetrails/${name}`, types: "dist/index.d.ts" }),
      );
      write(`node_modules/@blazetrails/${name}/dist/index.d.ts`, types);
    };
    stub("activerecord", 'export { Base } from "./base.js";\n');
    write(
      "node_modules/@blazetrails/activerecord/dist/base.d.ts",
      "export declare class Base {}\n",
    );
    stub("actionpack", "export declare namespace ActionController {\n  class Base {}\n}\n");
    stub("activejob", "export declare namespace ActiveJob {\n  class Base {}\n}\n");
    stub("actionmailer", "export declare class Base {}\n");
    write(
      "app/controllers/application-controller.ts",
      'import { ActionController } from "@blazetrails/actionpack";\nexport class ApplicationController extends ActionController.Base {}\n',
    );
    write(
      "app/jobs/application-job.ts",
      'import { ActiveJob } from "@blazetrails/activejob";\nexport class ApplicationJob extends ActiveJob.Base {}\n',
    );
    write(
      "app/mailers/application-mailer.ts",
      'import { Base } from "@blazetrails/actionmailer";\nexport class ApplicationMailer extends Base {}\n',
    );
    write(
      "app/models/post.ts",
      'import { Base } from "@blazetrails/activerecord";\nexport class Post extends Base {}\nexport const title: number = new Post().title;\n',
    );
    const configPath = path.join(dir, "tsconfig.json");
    const model = path.join(dir, "app/models/post.ts");
    const others = [
      "controllers/application-controller",
      "jobs/application-job",
      "mailers/application-mailer",
    ].map((file) => path.join(dir, `app/${file}.ts`));
    const schemaColumnsByTable = { posts: { title: "string" } };

    expect([...collectBaseDescendants(configPath).modelFiles]).toEqual([model]);

    const { host } = createArTrailsProgram(configPath, { schemaColumnsByTable });
    expect(host.getOriginalText(model)).toContain("class Post");
    for (const file of others) expect(host.getOriginalText(file)).toBeUndefined();

    const messages: string[] = [];
    createArSolutionBuilder([configPath], {
      schemaColumnsByTable,
      onDiagnostic: (d) => messages.push(d.text),
    }).build();
    expect(messages.join("\n")).toContain("is not assignable to type 'number'");
    expect(messages.join("\n")).not.toContain("Property 'title' does not exist");

    fs.unlinkSync(dir);
    fs.rmSync(real, { recursive: true, force: true });
  });
});
