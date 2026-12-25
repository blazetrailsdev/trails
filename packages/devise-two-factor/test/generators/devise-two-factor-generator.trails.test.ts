import { beforeEach, describe, expect, it, vi } from "vitest";
import { Base } from "@blazetrails/activerecord";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { DeviseGenerator } from "@blazetrails/devise/generators/active-record/devise-generator.js";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { Application, Trails } from "@blazetrails/trailties";
import "@blazetrails/trailties/generators";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import "@blazetrails/trailties/trailties/active-record";
import { DeviseTwoFactorGenerator } from "../../lib/generators/devise-two-factor/devise-two-factor-generator.js";

class DeviseTwoFactorGeneratorApp extends Application {}
class DeviseTwoFactorGeneratorTest extends TestCase {}
const destinationRoot = Dir.mktmpdir();
DeviseTwoFactorGeneratorTest.tests(DeviseTwoFactorGenerator);
DeviseTwoFactorGeneratorTest.destination(destinationRoot);
registerSpecType(/^DeviseTwoFactorGenerator$/, DeviseTwoFactorGeneratorTest);

const model = (devise: string, name = "User") => `export class ${name} extends ApplicationRecord {
  static {
    ${devise}
  }
}
`;

describe("DeviseTwoFactorGenerator", () => {
  let t: TestCase;

  const write = async (path: string, content: string) => {
    const file = File.join(destinationRoot, path);
    await FileUtils.mkdirPAsync(File.dirname(file));
    await File.writeAsync(file, content);
  };
  const read = (path: string) => File.readAsync(File.join(destinationRoot, path));

  beforeEach(async (context) => {
    t = context.testCase as TestCase;
    Trails.application = DeviseTwoFactorGeneratorApp.instance();
    t.prepareDestination();
    await write("tsconfig.json", "{}");
    await write("config/initializers/devise.ts", "Devise.setup((config) => {\n});\n");
    await Trails.application.loadGenerators();
    vi.spyOn(process, "cwd").mockReturnValue(destinationRoot);
    Base.configurations({ [String(Trails.env)]: { adapter: "sqlite3", database: ":memory:" } });
    return () => vi.restoreAllMocks();
  });

  it("creates the migration", async () => {
    await write("app/models/user.ts", model('this.devise("databaseAuthenticatable");'));
    await t.runGenerator(["User"]);
    await t.assertMigration("db/migrate/add_devise_two_factor_to_users.ts", (content: string) => {
      expect(content).toContain('addColumn("users", "otp_secret", "string")');
      expect(content).toContain('addColumn("users", "consumed_timestep", "integer")');
      expect(content).toContain('addColumn("users", "otp_required_for_login", "boolean")');
    });
  });

  it("adds the strategy to the Warden config for the scope", async () => {
    await write("app/models/admin-user.ts", model("this.devise();", "AdminUser"));
    await t.runGenerator(["AdminUser"]);
    expect(await read("config/initializers/devise.ts")).toBe(`Devise.setup((config) => {
  config.warden((manager) => {
    manager.defaultStrategies({ scope: "admin_user" }).unshift("twoFactorAuthenticatable");
  });

});
`);
    expect(await read("app/models/admin-user.ts")).toContain("twoFactorAuthenticatable");
  });

  it.each([
    ["first", '"databaseAuthenticatable", "lockable"', '"lockable"'],
    ["middle", '"a", "databaseAuthenticatable", "lockable"', '"a", "lockable"'],
    ["last", '"lockable", "databaseAuthenticatable"', '"lockable"'],
    ["only", '"databaseAuthenticatable"', ""],
    ["single-quoted", "'databaseAuthenticatable', 'lockable'", "'lockable'"],
  ])("removes databaseAuthenticatable as the %s entry", async (_, before, after) => {
    await write("app/models/user.ts", model(`this.devise(${before});`));
    await t.runGenerator(["User"]);
    expect(await read("app/models/user.ts")).toBe(`export class User extends ApplicationRecord {
  static {
    this.devise("twoFactorAuthenticatable");
  }

  static {
    this.devise(${after});
  }
}
`);
  });

  it("edits the model devise generates", async () => {
    await write("app/models/user.ts", "export class User extends ApplicationRecord {\n}\n");
    const content = (
      DeviseGenerator.prototype as unknown as { modelContents(): string }
    ).modelContents();
    await write(
      "app/models/user.ts",
      `export class User extends ApplicationRecord {\n${content}}\n`,
    );
    await t.runGenerator(["User"]);
    const edited = await read("app/models/user.ts");
    expect(edited).not.toContain("databaseAuthenticatable");
    expect(edited).toContain('this.devise("registerable",\n');
    expect(edited).not.toContain("attrAccessible");
  });

  it("leaves databaseAuthenticatable on a later line, as the gem does", async () => {
    await write(
      "app/models/user.ts",
      model('this.devise(\n      "lockable",\n      "databaseAuthenticatable",\n    );'),
    );
    await t.runGenerator(["User"]);
    expect(await read("app/models/user.ts")).toContain("databaseAuthenticatable");
  });

  it("edits a namespaced model as the model generator writes it", async () => {
    await write("app/models/application-record.ts", "export class ApplicationRecord {}\n");
    await DeviseGenerator.start(["admin/user", "--quiet"], { destinationRoot });
    const generated = await read("app/models/admin/user.ts");
    expect(generated).toContain("export class User extends ApplicationRecord {\n");
    expect(generated).toContain('this.devise("databaseAuthenticatable", "registerable",');

    await t.runGenerator(["admin/user"]);
    const edited = await read("app/models/admin/user.ts");
    expect(edited).toContain('this.devise("twoFactorAuthenticatable");');
    expect(edited).toContain('this.devise("registerable",');
    expect(edited).not.toContain("databaseAuthenticatable");
  });
});
