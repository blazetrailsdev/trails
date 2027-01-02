import { File } from "@blazetrails/ruby-compat/file";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generatedApp, type GeneratedApp } from "../../../trailties/test/support/generated-app.js";

const APPLICATION_CONTROLLER = `import { ActionController } from "@blazetrails/actionpack";
import { Authorization } from "@blazetrails/pundit";
import { include, type Included } from "@blazetrails/ruby-compat/include";

export interface ApplicationController extends Included<typeof Authorization> {}
export class ApplicationController extends ActionController.Base {
  static {
    include(this, Authorization);
  }

  punditUser(): unknown {
    return null;
  }
}
`;

const POST_POLICY = `import type { Relation } from "@blazetrails/activerecord";
import type { Post } from "../models/post.ts";
import { ApplicationPolicy } from "./application-policy.ts";

class Scope extends ApplicationPolicy.Scope {
  declare protected readonly scope: Relation<Post>;

  resolve() {
    return this.scope.where({ title: "Hello" });
  }
}

export class PostPolicy extends ApplicationPolicy {
  static Scope = Scope;
}
`;

const SCOPE_READER = `import { ApplicationPolicy } from "./application-policy.ts";

export class ScopeReader {
  static scope = new ApplicationPolicy.Scope(null, null).scope;
}
`;

const WITHOUT_OPTIONAL_PEERS = `import { registerHooks } from "node:module";
registerHooks({
  resolve(specifier, context, next) {
    if (/^(vitest|@blazetrails\\/(trailties|actionview))(\\/|$)/.test(specifier)) {
      throw new Error("not installed: " + specifier);
    }
    return next(specifier, context);
  },
});
const { Pundit } = await import("@blazetrails/pundit");
console.log(typeof Pundit.authorize);
`;

describe("Pundit in a generated app", { timeout: 300_000 }, () => {
  let app: GeneratedApp;

  const write = (rel: string, body: string): void => {
    File.write(File.join(app.root, rel), body);
  };

  const succeed = async (...command: string[]): Promise<string> => {
    const [output, passed] = await app.run(...command);
    expect(passed, output).toBe(true);
    return output;
  };

  beforeAll(async () => {
    app = await generatedApp("pundit");
    const manifest = File.join(app.root, "package.json");
    const json = JSON.parse(File.read(manifest)) as { dependencies: Record<string, string> };
    json.dependencies["@blazetrails/pundit"] = "*";
    File.write(manifest, JSON.stringify(json));
    const tsconfig = File.join(app.root, "tsconfig.json");
    write(
      "tsconfig.json",
      File.read(tsconfig).replace('"strict": true,', '"declaration": true,\n    $&'),
    );
    await succeed("node", "bin/trails", "generate", "scaffold", "post", "title:string");
    await succeed("node", "bin/trails", "db:migrate");
    write("app/controllers/application-controller.ts", APPLICATION_CONTROLLER);
    for (const args of [["pundit:install"], ["pundit:policy", "post"], ["rspec:policy", "post"]]) {
      await succeed("node", "bin/trails", "generate", ...args);
    }
  }, 180_000);

  afterAll(() => app.remove());

  it("finds the generators and runs the test and the spec they write", async () => {
    expect(File.isExist(File.join(app.root, "app/policies/application-policy.ts"))).toBe(true);
    expect(File.isExist(File.join(app.root, "app/policies/post-policy.ts"))).toBe(true);
    write(
      "vitest.policies.config.ts",
      'export default { test: { server: { deps: { external: [/\\/packages\\/[^/]+\\/dist\\//] } }, globalSetup: ["test/global-setup.ts"], include: ["{test,spec}/policies/*.{test,spec}.ts"] } };\n',
    );
    const output = await succeed(
      "node_modules/.bin/vitest",
      "run",
      "--config",
      "vitest.policies.config.ts",
      "--no-color",
    );
    expect(output).toMatch(/Test Files .*2 skipped \(2\)/);
    expect(output).toMatch(/10 todo/);
  });

  it("type-checks a policy with its Scope and an awaited predicate in a view, and no other", async () => {
    const show = "app/views/posts/show.html.tse";
    write(
      show,
      "<% if (await policy(this.post).isEdit()) { %>Edit<% } %>\n<%= String(await policyScope(this.post)) %>\n",
    );
    write("app/policies/post-policy.ts", POST_POLICY);
    await succeed("npm", "run", "build");

    write(
      show,
      [
        "<% if (policy(this.post).isEdit()) { %>Edit<% } %>",
        "<% if (!policy(this.post).isEdit()) { %>Read only<% } %>",
        "<%= policy(this.post).user %>",
        "",
      ].join("\n"),
    );
    write("app/policies/scope-reader.ts", SCOPE_READER);
    const [output, passed] = await app.run("npm", "run", "build");
    expect(passed).toBe(false);
    expect(output).toMatch(/scope-reader\.ts\(\d+,\d+\): error TS2445/);
    expect(output.match(/show\.html\.tse\(\d+,\d+\): error TS\d+/g)).toEqual([
      expect.stringMatching(/\(1,\d+\): error TS2801/),
      expect.stringMatching(/\(2,\d+\): error TS2801/),
      expect.stringMatching(/\(3,\d+\): error TS2339/),
    ]);
  });

  it("lists both policy directories in trails stats", async () => {
    const output = await succeed("node", "bin/trails", "stats");
    expect(output).toMatch(/\| Policies +\|/);
    expect(output).toMatch(/\| Policy tests +\|/);
  });

  it("imports its root entry without trailties, actionview or vitest", async () => {
    write("without-peers.mjs", WITHOUT_OPTIONAL_PEERS);
    expect(await succeed("node", "without-peers.mjs")).toContain("function");
  });
});
