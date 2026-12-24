import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import "./spec-helper.js";
import { Base, Migration, MigrationContext } from "@blazetrails/activerecord";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { capture } from "@blazetrails/activesupport/testing/stream";
import { PaperTrail, VersionConcern, type VersionClass } from "@blazetrails/paper-trail";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { FileUtils } from "@blazetrails/ruby-compat/file-utils";
import { constSet, include } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Trails } from "@blazetrails/trailties";
import "@blazetrails/trailties/generators";
import { TestCase } from "@blazetrails/trailties/generators/test-case";
import { InstallGenerator } from "../lib/generators/paper-trail/install/install-generator.js";
import { UpdateItemSubtypeGenerator } from "../lib/generators/paper-trail/update-item-subtype/update-item-subtype-generator.js";
import { Animal, ApplicationRecord, Cat, Dog, Plant, Widget } from "./dummy-app/app/models.js";
import { isPostgres } from "./dummy-app/config/database.js";
import buildTemplates from "./support/build-templates.js";
import { PaperTrailSpecMigrator } from "./support/paper-trail-spec-migrator.js";

class GeneratedInstallTest extends TestCase {
  static {
    this.useTransactionalTests = false;
  }
}
GeneratedInstallTest.tests(InstallGenerator);
GeneratedInstallTest.destination(PaperTrailSpecMigrator.mktmpdir());
registerSpecType(/^the install migration$/, GeneratedInstallTest);
class GeneratedUpdateTest extends TestCase {
  static {
    this.useTransactionalTests = false;
  }
}
GeneratedUpdateTest.tests(UpdateItemSubtypeGenerator);
GeneratedUpdateTest.destination(PaperTrailSpecMigrator.mktmpdir());
registerSpecType(/^the update-item-subtype migration$/, GeneratedUpdateTest);

afterAll(() => {
  for (const klass of [GeneratedInstallTest, GeneratedUpdateTest]) {
    FileUtils.rmRf((klass as unknown as { destinationRoot: string }).destinationRoot);
  }
});

const { Version } = PaperTrail;
let t: TestCase;

async function migrate(): Promise<void> {
  const migrations = new MigrationContext(File.join(t.destinationRoot, "db/migrate"));
  for (const proxy of await migrations.migrations) await proxy.migrate("up");
}

async function prepare(testCase: unknown): Promise<void> {
  await buildTemplates();
  await Base.leaseConnection();
  t = testCase as TestCase;
  await Trails.application!.loadGenerators();
  FileUtils.rmRf(t.destinationRoot);
  (t.constructor as typeof TestCase).destination(PaperTrailSpecMigrator.mktmpdir());
  Migration.verbose = false;
}

class GeneratedVersion extends ApplicationRecord {
  static {
    constSet(TopLevel, "GeneratedVersion", this);
    include(this, VersionConcern);
  }
}

class GeneratedWidget extends ApplicationRecord {
  declare name: string | null;

  static {
    constSet(TopLevel, "GeneratedWidget", this);
    this.tableName = "widgets";
    this.hasPaperTrail({ versions: { className: "GeneratedVersion" } });
  }
}

describe("the install migration", { meta: { versioning: true } }, () => {
  beforeEach((context) => prepare(context.testCase));

  afterEach(async () => {
    const connection = await Base.leaseConnection();
    await connection.dropTable("generated_versions", { ifExists: true });
    await Widget.deleteAll();
    FileUtils.rmRf(t.destinationRoot);
  });

  it("creates a table versions are recorded in", async () => {
    await t.runGenerator(["GeneratedVersion", "--with-changes"]);
    await migrate();
    const versions = GeneratedVersion as unknown as VersionClass;
    await versions.loadSchema();
    expect([...versions.columnNames()].sort()).toEqual(
      ["id", "whodunnit", "created_at", "item_id", "item_type", "event", "object"]
        .concat("object_changes")
        .sort(),
    );
    const widget = await GeneratedWidget.create({ name: "Henry" });
    await widget.update({ name: "Harry" });
    expect(await versions.count()).toBe(2);
    const version = (await versions.order("id").last())!;
    expect(((await version.reify()) as GeneratedWidget).name).toBe("Henry");
    expect((await version.changeset())!.get("name")).toEqual(["Henry", "Harry"]);
  });

  it.runIf(isPostgres())("fills in the subtype of versions with uuid ids", async () => {
    await t.runGenerator(["GeneratedVersion", "--with-changes", "--uuid"]);
    await migrate();
    const connection = await Base.leaseConnection();
    await connection.addColumn("generated_versions", "item_subtype", "string");
    const versions = GeneratedVersion as unknown as VersionClass;
    await versions.resetColumnInformation();
    await versions.loadSchema();
    for (const species of ["Cat", "Cat", "Dog", 5]) {
      const object = PaperTrail.serializer.dump({ species });
      await versions.createBang({ item_type: "Animal", item_id: "1", event: "update", object });
    }
    FileUtils.rmRf(File.join(t.destinationRoot, "db/migrate"));
    GeneratedInstallTest.tests(UpdateItemSubtypeGenerator);
    try {
      await t.runGenerator(["--version-class-name=GeneratedVersion"]);
    } finally {
      GeneratedInstallTest.tests(InstallGenerator);
    }
    await migrate();
    expect(await versions.order("created_at").pluck("item_subtype")).toEqual([
      "Cat",
      "Cat",
      "Dog",
      "5",
    ]);
  });

  it("adds the trailtie import to config/application.ts once, after boot", async () => {
    const application = File.join(t.destinationRoot, "config/application.ts");
    FileUtils.mkdirP(File.dirname(application));
    File.write(
      application,
      'import "./boot.ts";\n\nimport { Trails } from "@blazetrails/trailties";\n\nexport {};\n',
    );
    await t.runGenerator();
    await t.runGenerator();
    expect(File.read(application)).toBe(
      'import "./boot.ts";\n\nimport { Trails } from "@blazetrails/trailties";\n' +
        'import "@blazetrails/paper-trail/frameworks/trails.js";\n\nexport {};\n',
    );
  });

  it("says which import to add when it cannot add it", async () => {
    expect(await t.runGenerator()).toContain(
      'Add this line to config/application.ts:\n\n  import "@blazetrails/paper-trail/frameworks/trails.js";',
    );
  });

  it("keeps an existing migration and says so", async () => {
    await t.runGenerator();
    const [file] = Dir.glob(File.join(t.destinationRoot, "db/migrate/*_create_versions.ts"));
    File.write(file, "// mine");
    const stderr = await capture("stderr", () =>
      Dir.chdir(t.destinationRoot, () => t.runGenerator()),
    );
    expect(stderr).toContain("Migration already exists: create_versions");
    const files = Dir.glob(File.join(t.destinationRoot, "db/migrate/*"));
    expect(files).toEqual([file]);
    expect(File.read(file)).toBe("// mine");
  });
});

describe("the update-item-subtype migration", { meta: { versioning: true } }, () => {
  beforeEach((context) => prepare(context.testCase));

  afterEach(async () => {
    for (const klass of [Version, Animal, Plant]) await klass.deleteAll();
    FileUtils.rmRf(t.destinationRoot);
  });

  it("fills in the subtype of old versions from the inheritance column", async () => {
    for (const klass of [Cat, Dog]) {
      const animal = await klass.create({ name: "a" });
      await animal.update({ name: "b" });
    }
    await Version.updateAll({ item_subtype: null });
    await t.runGenerator();
    await t.assertMigration("db/migrate/update_versions_for_item_subtype.ts");
    await migrate();
    const updates = await Version.where({ event: "update" }).order("id").toArray();
    expect(updates.map((version) => version.item_subtype)).toEqual(["Cat", "Dog"]);
    expect(await updates[0].reify()).toBeInstanceOf(Cat);
    expect(await updates[1].reify()).toBeInstanceOf(Dog);
  });

  it("reads the column a hint names, only for the versions the hint covers", async () => {
    for (const name of ["a", "b"]) {
      const animal = await Animal.create({ name });
      await animal.update({ name: "Dog" });
      await animal.update({ name: "Cat" });
    }
    await Version.updateAll({ item_subtype: null });
    const ids = (await Version.order("id").pluck("id")) as number[];
    await t.runGenerator([`Animal(name):${ids[0]}..${ids[2]}`]);
    await migrate();
    expect(await Version.order("id").pluck("item_subtype")).toEqual([
      "a",
      "a",
      "Dog",
      null,
      null,
      null,
    ]);
  });

  it("names the migration and the class after --version-class-name", async () => {
    await t.runGenerator(["--version-class-name=CommentVersion"]);
    await t.assertMigration(
      "db/migrate/update_comment_versions_for_item_subtype.ts",
      /class UpdateCommentVersionsForItemSubtype extends/,
      /constantize\("CommentVersion"\)/,
    );
  });
});
