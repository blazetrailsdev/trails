import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { describe, it, expect, beforeAll, beforeEach, vi } from "vitest";
import "../../models/dats.js";
import {
  assertDeprecatedAssociation,
  assertNotDeprecatedAssociation,
  contextForMethod,
} from "../../support/deprecated-associations-test-helpers.js";
import { DATSCategory } from "../../models/dats/category.js";
import { DATSPost } from "../../models/dats/post.js";
import { readFile } from "fs/promises";
import { fileURLToPath } from "url";
import { Base, AssociationTypeMismatch, ReadOnlyRecord } from "../../../lib/index.js";
import { assertQueriesCount } from "../../../lib/testing/query-assertions.js";
import {
  assert,
  assertNot,
  assertPredicate,
  assertNotPredicate,
  assertEmpty,
  assertNotEmpty,
  assertNoDifference,
  assertDifference,
  assertNothingRaised,
  assertRespondTo,
} from "@blazetrails/activesupport/testing/assertions";
import { fixtures } from "../../support/use-fixtures.js";
import { Project, SpecialProject } from "../../models/project.js";
import {
  Developer,
  SubDeveloper,
  DeveloperWithBeforeDestroyRaise,
  LazyBlockDeveloperCalledDavid,
} from "../../models/developer.js";
import { Tag } from "../../models/tag.js";
import { Category } from "../../models/category.js";
import { Post } from "../../models/post.js";
import { Country } from "../../models/country.js";
import { Treaty } from "../../models/treaty.js";
import { Vertex } from "../../models/vertex.js";
import { Student } from "../../models/student.js";
import { Lesson } from "../../models/lesson.js";
import { User } from "../../models/user.js";
import { Parrot } from "../../models/parrot.js";
import { Pirate } from "../../models/pirate.js";
import { Treasure } from "../../models/treasure.js";
import { RichPerson } from "../../models/person.js";
import { PublisherArticle } from "../../models/publisher/article.js";
import { PublisherMagazine } from "../../models/publisher/magazine.js";
import { Professor } from "../../models/professor.js";
import { Course } from "../../models/course.js";
import { withSecondPool } from "../../support/setup-second-pool.js";
import "../../models/mentor.js";
import "../../models/tagging.js";
import "../../models/author.js";
import "../../models/categorization.js";
import "../../models/price-estimate.js";
import "../../models/job.js";
import "../../models/computer.js";
import "../../models/vertex.js";
import "../../models/user.js";

class ProjectWithSymbolsForKeys extends Base {
  static {
    this.tableName = "projects";
    this.hasAndBelongsToMany("developers", {
      className: "DeveloperWithSymbolsForKeys",
      joinTable: "developers_projects",
      foreignKey: "project_id",
      associationForeignKey: "developer_id",
    });
  }
}
constSet(TopLevel, "ProjectWithSymbolsForKeys", ProjectWithSymbolsForKeys);
DescendantsTracker.registerSubclass(Base, ProjectWithSymbolsForKeys);

class DeveloperWithSymbolsForKeys extends Base {
  static {
    this.tableName = "developers";
    this.hasAndBelongsToMany("projects", {
      className: "ProjectWithSymbolsForKeys",
      joinTable: "developers_projects",
      associationForeignKey: "project_id",
      foreignKey: "developer_id",
    });
  }
}
constSet(TopLevel, "DeveloperWithSymbolsForKeys", DeveloperWithSymbolsForKeys);
DescendantsTracker.registerSubclass(Base, DeveloperWithSymbolsForKeys);

class DeveloperWithSymbolClassName extends Developer {
  static {
    this.hasAndBelongsToMany("projects", {
      className: "ProjectWithSymbolsForKeys",
    });
  }
}
constSet(TopLevel, "DeveloperWithSymbolClassName", DeveloperWithSymbolClassName);
DescendantsTracker.registerSubclass(Developer, DeveloperWithSymbolClassName);

class DeveloperForProjectWithAfterCreateHook extends Base {
  static {
    this.tableName = "developers";
    this.hasAndBelongsToMany("projects", {
      className: "ProjectWithAfterCreateHook",
      joinTable: "developers_projects",
      associationForeignKey: "project_id",
      foreignKey: "developer_id",
    });
  }
}
constSet(
  TopLevel,
  "DeveloperForProjectWithAfterCreateHook",
  DeveloperForProjectWithAfterCreateHook,
);
DescendantsTracker.registerSubclass(Base, DeveloperForProjectWithAfterCreateHook);

class ProjectWithAfterCreateHook extends Base {
  static {
    this.tableName = "projects";
    this.hasAndBelongsToMany("developers", {
      className: "DeveloperForProjectWithAfterCreateHook",
      joinTable: "developers_projects",
      foreignKey: "project_id",
      associationForeignKey: "developer_id",
    });

    this.afterCreate(async function (record: any) {
      const david = await (DeveloperForProjectWithAfterCreateHook as any).findByName("David");
      await david.projects.push(record);
    });
  }
}
constSet(TopLevel, "ProjectWithAfterCreateHook", ProjectWithAfterCreateHook);
DescendantsTracker.registerSubclass(Base, ProjectWithAfterCreateHook);

class DeveloperWithExtendOption extends Developer {
  static namedExtension = {
    category(): string {
      return "sns";
    },
  };

  static {
    this.hasAndBelongsToMany("projects", { extend: DeveloperWithExtendOption.namedExtension });
  }
}
constSet(TopLevel, "DeveloperWithExtendOption", DeveloperWithExtendOption);
DescendantsTracker.registerSubclass(Developer, DeveloperWithExtendOption);

class ProjectUnscopingDavidDefaultScope extends Base {
  static {
    this.tableName = "projects";
    this.hasAndBelongsToMany(
      "developers",
      function (this: any) {
        return this.unscope({ ":where": "name" });
      },
      {
        className: "LazyBlockDeveloperCalledDavid",
        joinTable: "developers_projects",
        foreignKey: "project_id",
        associationForeignKey: "developer_id",
      },
    );
  }
}
constSet(TopLevel, "ProjectUnscopingDavidDefaultScope", ProjectUnscopingDavidDefaultScope);
DescendantsTracker.registerSubclass(Base, ProjectUnscopingDavidDefaultScope);

class Kitchen extends Base {
  static {
    this.hasOne("sink");
  }
}
constSet(TopLevel, "Kitchen", Kitchen);
DescendantsTracker.registerSubclass(Base, Kitchen);

class Sink extends Base {
  static {
    this.hasAndBelongsToMany("sources", {
      joinTable: "edges",
      className: "Source",
      foreignKey: "sink_id",
      associationForeignKey: "source_id",
    });
    this.belongsTo("kitchen");
    this.acceptsNestedAttributesFor("kitchen");
  }
}
constSet(TopLevel, "Sink", Sink);
DescendantsTracker.registerSubclass(Base, Sink);

class Source extends Base {
  static {
    this.tableName = "humans";
    this.hasAndBelongsToMany("sinks", {
      joinTable: "edges",
      className: "Sink",
      foreignKey: "source_id",
      associationForeignKey: "sink_id",
    });
  }
}
constSet(TopLevel, "Source", Source);
DescendantsTracker.registerSubclass(Base, Source);

async function assertIncludes(
  collection: { isInclude(obj: unknown): boolean | Promise<boolean> },
  obj: unknown,
  message?: string,
): Promise<void> {
  assertRespondTo(collection, "isInclude");
  assert(await collection.isInclude(obj), message ?? `Expected the collection to include ${obj}`);
}

describe("HasAndBelongsToManyAssociationsTest", () => {
  const { categories, developers, projects, parrots, pirates, computers } = fixtures([
    "accounts",
    "companies",
    "categories",
    "posts",
    "categoriesPosts",
    "developers",
    "projects",
    "developersProjects",
    "parrots",
    "pirates",
    "parrotsPirates",
    "treasures",
    "priceEstimates",
    "tags",
    "taggings",
    "computers",
  ]);

  withSecondPool();

  beforeAll(async () => {
    await Country.loadSchema();
    await Treaty.loadSchema();
  });

  it.skip("marshal dump", () => {
    // PERMANENT-SKIP: Ruby-only (see packages/parity/lib/api-compare/unported-files.ts) — marshal
  });

  it("should property quote string primary keys", async () => {
    const country = await Country.create({ country_id: "c1", name: "India" });
    const treaty = new Treaty({ treaty_id: "t1", name: "peace" });
    await country.treaties.push(treaty);

    const con = await Base.leaseConnection();
    const rows = await con.selectRows("select * from countries_treaties");
    const record = rows[rows.length - 1] as string[];
    expect(record[0]).toBe("c1");
    expect(record[1]).toBe("t1");
  });

  it("proper usage of primary keys and join table", async () => {
    const country = await Country.create({ country_id: "c1", name: "India" });
    const treaty = new Treaty({ treaty_id: "t1", name: "peace" });
    await country.treaties.push(treaty);

    expect(Country.primaryKey).toBe("country_id");
    expect(Treaty.primaryKey).toBe("treaty_id");

    const found = await Country.first();
    expect(await found!.treaties.count()).toBe(1);
  });

  it("has and belongs to many", async () => {
    const david = await Developer.find(1);
    assertNotEmpty(await david.projects);
    expect(await david.projects.size()).toBe(2);

    const activeRecord = await Project.find(1);
    const devs = await activeRecord.developers;
    assertNotEmpty(devs);
    expect(devs.length).toBe(3);
    expect(devs.map((d) => d.id)).toContain(david.id);
  });

  it("adding single", async () => {
    const jamis = await Developer.find(2);
    await jamis.projects.reload();
    const actionController = await Project.find(2);
    expect(await jamis.projects.size()).toBe(1);
    expect(await actionController.developers.size()).toBe(1);

    await jamis.projects.push(actionController);

    expect(await jamis.projects.size()).toBe(2);
    expect(await (await jamis.projects.reload()).size()).toBe(2);
    expect(await (await actionController.developers.reload()).size()).toBe(2);
  });

  it("adding type mismatch", async () => {
    const jamis = await Developer.find(2);
    await expect(jamis.projects.push(null as any)).rejects.toThrow(AssociationTypeMismatch);
    await expect(jamis.projects.push(1 as any)).rejects.toThrow(AssociationTypeMismatch);
  });

  it("adding from the project", async () => {
    const jamis = await Developer.find(2);
    const actionController = await Project.find(2);
    await actionController.developers.reload();
    expect(await jamis.projects.size()).toBe(1);
    expect(await actionController.developers.size()).toBe(1);

    await actionController.developers.push(jamis);

    expect(await (await jamis.projects.reload()).size()).toBe(2);
    expect(await actionController.developers.size()).toBe(2);
    expect(await (await actionController.developers.reload()).size()).toBe(2);
  });

  it("adding from the project fixed timestamp", async () => {
    const jamis = await Developer.find(2);
    const actionController = await Project.find(2);
    await actionController.developers.reload();
    expect(await jamis.projects.size()).toBe(1);
    expect(await actionController.developers.size()).toBe(1);
    const updatedAt = String((jamis as any).updated_at);

    await actionController.developers.push(jamis);

    expect(String((jamis as any).updated_at)).toBe(updatedAt);
    expect(await (await jamis.projects.reload()).size()).toBe(2);
    expect(await actionController.developers.size()).toBe(2);
    expect(await (await actionController.developers.reload()).size()).toBe(2);
  });

  it("adding multiple", async () => {
    const aredridel = await Developer.create({ name: "Aredridel", salary: 50000 });
    await aredridel.projects.reload();
    await aredridel.projects.push(await Project.find(1), await Project.find(2));
    expect(await aredridel.projects.size()).toBe(2);
    expect(await (await aredridel.projects.reload()).size()).toBe(2);
  });

  it("adding a collection", async () => {
    const aredridel = await Developer.create({ name: "Aredridel", salary: 50000 });
    await aredridel.projects.reload();
    await aredridel.projects.concat(await Project.find(1), await Project.find(2));
    expect(await aredridel.projects.size()).toBe(2);
    expect(await (await aredridel.projects.reload()).size()).toBe(2);
  });

  it("habtm adding before save", async () => {
    const noOfDevels = Number(await Developer.count());
    const noOfProjects = Number(await Project.count());
    const aredridel = new Developer({ name: "Aredridel", salary: 50000 });
    const projekt = new Project({ name: "Projekt" });
    await aredridel.projects.concat(await Project.find(1), projekt);
    assertNotPredicate(aredridel, (r) => r.isPersisted());
    assertNotPredicate(projekt, (r) => r.isPersisted());
    assert(await aredridel.save());
    assertPredicate(aredridel, (r) => r.isPersisted());
    expect(Number(await Developer.count())).toBe(noOfDevels + 1);
    expect(Number(await Project.count())).toBe(noOfProjects + 1);
    expect(await aredridel.projects.size()).toBe(2);
    expect(await (await aredridel.projects.reload()).size()).toBe(2);
  });

  it("habtm saving multiple relationships", async () => {
    const newProject = new Project({ name: "Grimetime" });
    const amountOfDevelopers = 4;
    const devs = [];
    for (let i = amountOfDevelopers - 1; i >= 0; i--) {
      devs.push(await Developer.create({ name: `JME ${i}`, salary: 50000 }));
    }

    await (newProject as any).association("developers").idsWriter([devs[0].id, devs[1].id]);
    await (newProject as any)
      .association("developersWithCallbacks")
      .idsWriter([devs[2].id, devs[3].id]);
    assert(await newProject.save());

    await newProject.reload();
    expect(await newProject.developers.size()).toBe(amountOfDevelopers);
    expect((await newProject.developers).map((d) => d.id)).toEqual(devs.map((d) => d.id));
  });

  it("habtm distinct order preserved", async () => {
    const activeRecord = projects("active_record");
    const expected = [developers("poor_jamis").id, developers("jamis").id, developers("david").id];
    const nonUnique = (await activeRecord.nonUniqueDevelopers).map((d) => d.id);
    expect(nonUnique).toEqual(expected);
    const unique = (await activeRecord.developers).map((d) => d.id);
    expect(unique).toEqual(expected);
  });

  it("habtm collection size from build", async () => {
    const devel = await Developer.create({ name: "Fred Wu", salary: 50000 });
    await devel.projects.push(await Project.create({ name: "Grimetime" }));
    devel.projects.build();

    expect(await devel.projects.size()).toBe(2);
  });

  it("habtm collection size from params", async () => {
    const devel = new Developer({ projects_attributes: { "0": {} } });
    expect(await devel.projects.size()).toBe(1);
  });

  it("build", async () => {
    const devel = await Developer.find(1);

    let proj!: Project;
    await assertQueriesCount(0, async () => {
      proj = devel.projects.build({ name: "Projekt" });
    });
    assertNotPredicate(devel.projects, (r) => r.loaded);

    expect(await devel.projects.last()).toBe(proj);
    assertPredicate(devel.projects, (r) => r.loaded);

    assertNotPredicate(proj, (r) => r.isPersisted());
    await devel.save();
    assertPredicate(proj, (r) => r.isPersisted());
    expect(await devel.projects.last()).toBe(proj);
    const sorted = (await (await Developer.find(1)).projects)
      .slice()
      .sort((a: any, b: any) => Number(a.id) - Number(b.id));
    expect(sorted[sorted.length - 1]?.id).toBe(proj.id);
  });

  it("new aliased to build", async () => {
    const devel = await Developer.find(1);

    let proj!: Project;
    await assertQueriesCount(0, async () => {
      proj = devel.projects.new({ name: "Projekt" });
    });
    assertNotPredicate(devel.projects, (r) => r.loaded);

    expect(await devel.projects.last()).toBe(proj);
    assertPredicate(devel.projects, (r) => r.loaded);

    assertNotPredicate(proj, (r) => r.isPersisted());
    await devel.save();
    assertPredicate(proj, (r) => r.isPersisted());
    expect(await devel.projects.last()).toBe(proj);
    const sorted = (await (await Developer.find(1)).projects)
      .slice()
      .sort((a: any, b: any) => Number(a.id) - Number(b.id));
    expect(sorted[sorted.length - 1]?.id).toBe(proj.id);
  });

  it("build by new record", async () => {
    const devel = new Developer({ name: "Marcel", salary: 75000 });
    devel.projects.build({ name: "Make bed" });
    const proj2 = devel.projects.build({ name: "Lie in it" });
    expect(await devel.projects.last()).toBe(proj2);
    assertNotPredicate(proj2, (r) => r.isPersisted());
    await devel.save();
    assertPredicate(devel, (r) => r.isPersisted());
    assertPredicate(proj2, (r) => r.isPersisted());
    expect(await devel.projects.last()).toBe(proj2);
    const found = (await (Developer as any).findByName("Marcel")) as Developer;
    expect((await found.projects.last())?.id).toBe(proj2.id);
  });

  it("create", async () => {
    const devel = await Developer.find(1);
    const proj = await devel.projects.create({ name: "Projekt" });
    assertNotPredicate(devel.projects, (r) => r.loaded);

    expect((await devel.projects.last())?.id).toBe(proj.id);
    assertNotPredicate(devel.projects, (r) => r.loaded);

    assertPredicate(proj, (r) => r.isPersisted());
    const sorted = (await (await Developer.find(1)).projects)
      .slice()
      .sort((a: any, b: any) => Number(a.id) - Number(b.id));
    expect(sorted[sorted.length - 1]?.id).toBe(proj.id);
  });

  it("creation respects hash condition", async () => {
    const post = categories("general").postWithConditions.build({ body: " " });
    assert(await post.save());
    expect(post.title).toBe("Yet Another Testing Title");

    const anotherPost = await categories("general").postWithConditions.create({ body: " " });
    assertPredicate(anotherPost, (r) => r.isPersisted());
    expect(anotherPost.title).toBe("Yet Another Testing Title");
  });

  it("distinct after the fact", async () => {
    const dev = developers("jamis");
    const activeRecord = projects("active_record");
    await dev.projects.push(activeRecord);
    await dev.projects.push(activeRecord);
    expect(await dev.projects.size()).toBe(3);
    expect((await dev.projects.distinct()).length).toBe(1);
  });

  it("distinct before the fact", async () => {
    const activeRecord = projects("active_record");
    await activeRecord.developers.push(developers("jamis"));
    await activeRecord.developers.push(developers("david"));
    expect(await (await activeRecord.developers.reload()).size()).toBe(3);
  });

  it("distinct option prevents duplicate push", async () => {
    const project = projects("active_record");
    await project.developers.push(developers("jamis"));
    await project.developers.push(developers("david"));
    expect(await project.developers.size()).toBe(3);

    await project.developers.push(developers("david"));
    await project.developers.push(developers("jamis"));
    expect(await project.developers.size()).toBe(3);
  });

  it("distinct when association already loaded", async () => {
    const project = projects("active_record");
    await project.developers.push(developers("jamis"));
    await project.developers.push(developers("david"));
    const reloaded = await Project.find(project.id);
    expect(await reloaded.developers.size()).toBe(3);
  });

  it("deleting", async () => {
    const david = await Developer.find(1);
    const activeRecord = await Project.find(1);
    await david.projects.reload();
    expect(await david.projects.size()).toBe(2);
    expect(await activeRecord.developers.size()).toBe(3);

    await david.projects.delete(activeRecord);

    expect(await david.projects.size()).toBe(1);
    expect(await (await david.projects.reload()).size()).toBe(1);
    expect(await (await activeRecord.developers.reload()).size()).toBe(2);
  });

  it("deleting array", async () => {
    const david = await Developer.find(1);
    await david.projects.reload();
    await david.projects.delete(...(await Project.all()));
    expect(await david.projects.size()).toBe(0);
    expect(await (await david.projects.reload()).size()).toBe(0);
  });

  it("deleting all", async () => {
    const david = await Developer.find(1);
    await david.projects.reload();
    await david.projects.clear();
    expect(await david.projects.size()).toBe(0);
    expect(await (await david.projects.reload()).size()).toBe(0);
  });

  it("removing associations on destroy", async () => {
    const david = await DeveloperWithBeforeDestroyRaise.find(1);
    assertNotEmpty(await david.projects);
    await david.destroy();
    assertEmpty(await david.projects);
    const joins = (
      await (
        await Base.leaseConnection()
      ).selectAll("SELECT * FROM developers_projects WHERE developer_id = 1")
    ).toArray();
    assertEmpty(joins);
  });

  it("destroying", async () => {
    const david = await Developer.find(1);
    const project = await Project.find(1);
    await david.projects.reload();
    expect(await david.projects.size()).toBe(2);
    expect(await project.developers.size()).toBe(3);

    await assertNoDifference(
      async () => Number(await Project.count()),
      null,
      async () => {
        await david.projects.destroy(project);
      },
    );

    const joins = (
      await (
        await Base.leaseConnection()
      ).selectAll(
        `SELECT * FROM developers_projects WHERE developer_id = ${david.id} AND project_id = ${project.id}`,
      )
    ).toArray();
    assertEmpty(joins);
    await david.reload();
    expect(await david.projects.size()).toBe(1);
    expect(await (await david.projects.reload()).size()).toBe(1);
  });

  it("destroying many", async () => {
    const david = await Developer.find(1);
    await david.projects.reload();
    const allProjects = await Project.all();

    await assertNoDifference(
      async () => Number(await Project.count()),
      null,
      async () => {
        await david.projects.destroy(...allProjects);
      },
    );

    const joins = (
      await (
        await Base.leaseConnection()
      ).selectAll(`SELECT * FROM developers_projects WHERE developer_id = ${david.id}`)
    ).toArray();
    assertEmpty(joins);
    await david.reload();
    expect(await david.projects.size()).toBe(0);
    expect(await (await david.projects.reload()).size()).toBe(0);
  });

  it("destroy all", async () => {
    const david = await Developer.find(1);
    await david.projects.reload();
    assertNotEmpty(await david.projects);

    await assertNoDifference(
      async () => Number(await Project.count()),
      null,
      async () => {
        await david.projects.destroyAll();
      },
    );

    const joins = (
      await (
        await Base.leaseConnection()
      ).selectAll(`SELECT * FROM developers_projects WHERE developer_id = ${david.id}`)
    ).toArray();
    assertEmpty(joins);

    assertEmpty(await david.projects);
    assertEmpty(await (await david.projects.reload()).toArray());
  });

  it("destroy associations destroys multiple associations", async () => {
    const george = parrots("george");
    assertNotEmpty(await george.pirates);
    assertNotEmpty(await george.treasures);

    await assertNoDifference(
      async () => Number(await Pirate.count()),
      null,
      async () => {
        await assertNoDifference(
          async () => Number(await Treasure.count()),
          null,
          async () => {
            await (george as any).destroyAssociations();
          },
        );
      },
    );

    assertEmpty(
      (
        await (
          await Parrot.leaseConnection()
        ).selectAll(`SELECT * FROM parrots_pirates WHERE parrot_id = ${george.id}`)
      ).toArray(),
    );
    assertEmpty(await (await george.pirates.reload()).toArray());

    assertEmpty(
      (
        await (
          await Parrot.leaseConnection()
        ).selectAll(`SELECT * FROM parrots_treasures WHERE parrot_id = ${george.id}`)
      ).toArray(),
    );
    assertEmpty(await (await george.treasures.reload()).toArray());
  });

  it("associations with conditions", async () => {
    const activeRecord = projects("active_record");
    const david = developers("david");
    expect(await activeRecord.developers.size()).toBe(3);
    expect(await activeRecord.developersNamedDavid.size()).toBe(1);
    expect(await activeRecord.developersNamedDavidWithHashConditions.size()).toBe(1);

    expect((await activeRecord.developersNamedDavid.find(david.id)).id).toBe(david.id);
    expect((await activeRecord.developersNamedDavidWithHashConditions.find(david.id)).id).toBe(
      david.id,
    );
    expect((await activeRecord.salariedDevelopers.find(david.id)).id).toBe(david.id);

    await activeRecord.developersNamedDavid.clear();
    await activeRecord.developers.reload();
    expect(await activeRecord.developers.size()).toBe(2);
  });

  it("find in association", async () => {
    const david = developers("david");
    const activeRecord = projects("active_record");
    const proxy = activeRecord.developers;
    expect((await proxy.find(david.id)).id).toBe(david.id);
    await proxy.reload();
    expect((await proxy.find(david.id)).id).toBe(david.id);
  });

  it("include uses array include after loaded", async () => {
    const activeRecord = projects("active_record");
    const proxy = activeRecord.developers;
    const loaded = await proxy.loadTarget();
    const developer = loaded[0];
    await assertQueriesCount(0, async () => {
      assertPredicate(proxy, (r) => r.loaded);
      expect(await proxy).toContain(developer);
    });
  });

  it("include checks if record exists if target not loaded", async () => {
    const activeRecord = projects("active_record");
    const david = developers("david");
    const proxy = activeRecord.developers;
    assertNotPredicate(proxy, (r) => r.loaded);
    await assertQueriesCount(1, async () => {
      await assertIncludes(proxy, david);
    });
    assertNotPredicate(proxy, (r) => r.loaded);
  });

  it("include returns false for non matching record to verify scoping", async () => {
    const activeRecord = projects("active_record");
    const bryan = await Developer.create({ name: "Bryan", salary: 50000 });
    const proxy = activeRecord.developers;
    assertNotPredicate(proxy, (r) => r.loaded);
    assertNot(await proxy.isInclude(bryan));
  });

  it("find with merged options", async () => {
    const activeRecord = projects("active_record");
    expect(await activeRecord.limitedDevelopers.size()).toBe(1);
    expect((await activeRecord.limitedDevelopers).length).toBe(1);
    expect((await (activeRecord.limitedDevelopers as any).limit(null).toArray()).length).toBe(3);
  });

  it("dynamic find should respect association order", async () => {
    const activeRecord = projects("active_record");
    const highIdJamis = await (activeRecord.developers as any).create({
      name: "Jamis",
    });

    const merged = (await activeRecord.developers.where("name = 'Jamis'").first()) as Developer;
    expect(merged.id).toBe(highIdJamis.id);

    const byName = (await (activeRecord.developers as any).findBy({
      name: "Jamis",
    })) as Developer;
    expect(byName.id).toBe(highIdJamis.id);
  });

  it("find should append to association order", async () => {
    const activeRecord = projects("active_record");
    const orderedDevelopers = (activeRecord.developers as any).order("projects.id");
    expect(orderedDevelopers.orderValues).toEqual([
      "developers.name desc, developers.id desc",
      "projects.id",
    ]);
  });

  it("dynamic find all should respect readonly access", async () => {
    const activeRecord = projects("active_record");
    for (const d of await activeRecord.readonlyDevelopers) {
      if (await d.isValid()) {
        await expect((d as any).saveBang()).rejects.toThrow(ReadOnlyRecord);
      }
    }
    for (const d of await activeRecord.readonlyDevelopers) {
      (d as any).isReadonly();
    }
  });

  it("new with values in collection", async () => {
    const jamis = await (DeveloperForProjectWithAfterCreateHook as any).findByName("Jamis");
    const david = await (DeveloperForProjectWithAfterCreateHook as any).findByName("David");
    const project = new ProjectWithAfterCreateHook({ name: "Cooking with Bertie" });
    await (project as any).developers.push(jamis);
    await (project as any).saveBang();
    await project.reload();

    const devs = await (project as any).developers.toArray();
    expect(devs.map((d: any) => d.id)).toContain(jamis.id);
    expect(devs.map((d: any) => d.id)).toContain(david.id);
  });

  it("find in association with options", async () => {
    const activeRecord = projects("active_record");
    const devs = await activeRecord.developers;
    expect(devs.length).toBe(3);
    const poorJamis = developers("poor_jamis");
    const first = (await activeRecord.developers.where("salary < 10000").first()) as Developer;
    expect(first.id).toBe(poorJamis.id);
  });

  it("association with extend option", async () => {
    const eponine = await DeveloperWithExtendOption.create({ name: "Eponine", salary: 80000 });
    expect(await (eponine as any).projects.category()).toBe("sns");
  });

  it("replace with less", async () => {
    const david = developers("david");
    const actionController = projects("action_controller");
    await david.projects.clear();
    await david.projects.push(actionController);
    assert(await david.save());
    expect((await david.projects).length).toBe(1);
  });

  it("replace with new", async () => {
    const david = developers("david");
    await david.projects.clear();
    const actionController = projects("action_controller");
    const newProj = await Project.create({ name: "ActionWebSearch" });
    await david.projects.push(actionController, newProj);
    const projs = await david.projects;
    expect(projs.length).toBe(2);
    expect(projs.map((p) => p.id)).not.toContain((await Project.find(1)).id);
  });

  it("replace on new object", async () => {
    const newDeveloper = new Developer({ name: "Matz", salary: 50000 });
    const actionController = projects("action_controller");
    const newProj = new Project({ name: "ActionWebSearch" });
    await newDeveloper.projects.concat(actionController, newProj);
    await newDeveloper.save();
    expect((await newDeveloper.projects).length).toBe(2);
  });

  it("consider type", async () => {
    const developer = (await Developer.all())[0];
    const specialProject = await SpecialProject.create({ name: "Special Project" });

    const otherProject = (await developer.projects)[0];
    await developer.specialProjects.push(specialProject);
    const fresh = await Developer.find(developer.id);

    const projs = await fresh.projects;
    expect(projs.map((p) => p.id)).toContain(specialProject.id);
    const specials = await fresh.specialProjects;
    expect(specials.map((p) => p.id)).toContain(specialProject.id);
    expect(specials.map((p) => p.id)).not.toContain(otherProject.id);
  });

  it("symbol join table", async () => {
    const developer = (await Developer.all())[0];
    const sp = await developer.symSpecialProjects.create({
      name: "omg",
    });
    const fresh = await Developer.find(developer.id);
    const specials = await fresh.symSpecialProjects;
    expect(specials.map((p) => p.id)).toContain(sp.id);
  });

  it("update columns after push without duplicate join table rows", async () => {
    const developer = new Developer({ name: "Kano", salary: 50000 });
    const project = await SpecialProject.create({ name: "Special Project" });
    assert(await developer.save());
    await developer.projects.push(project);
    await (developer as any).updateColumns({ name: "Bruza" });
    const rows = (
      await (
        await Base.leaseConnection()
      ).selectAll(
        `SELECT count(*) as c FROM developers_projects WHERE project_id = ${project.id} AND developer_id = ${developer.id}`,
      )
    ).toArray();
    expect(Number(rows[0].c)).toBe(1);
  });

  it("updating attributes on non rich associations", async () => {
    const welcome = (await categories("technology").posts.first())!;
    welcome.title = "Something else";
    assert(await welcome.saveBang());
  });

  it("habtm respects select", async () => {
    for (const o of await categories("technology").selectTestingPosts.reload()) {
      assertRespondTo(o, "correctness_marker");
    }
    assertRespondTo(
      await categories("technology").selectTestingPosts.first(),
      "correctness_marker",
    );
  });

  it("habtm selects all columns by default", async () => {
    const david = developers("david");
    const first = (await david.projects)[0];
    expect(Object.keys((first as any).attributes).sort()).toEqual(
      Project.columnNames().slice().sort(),
    );
  });

  it("habtm respects select query method", async () => {
    const david = developers("david");
    const first = (await (david.projects as any).select("id").toArray())[0];
    expect(Object.keys(first.attributes)).toEqual(["id"]);
  });

  it("join middle table alias", async () => {
    const records = await (Project as any)
      .includes(":developers_projects")
      .where()
      .not({ "developers_projects.joined_on": null })
      .toArray();
    expect(records.length).toBe(2);
  });

  it("join table alias", async () => {
    const records = await (Developer as any)
      .includes({ ":projects": ":developers" })
      .where()
      .not({ "developers_projects_projects_join.joined_on": null })
      .toArray();
    expect(records.length).toBe(3);
  });

  it("join with group", async () => {
    const group: string[] = [];
    for (const c of Developer.columnNames()) {
      group.push(`developers.${c}`);
      group.push(`developers_projects_2.${c}`);
    }
    for (const c of Project.columnNames()) group.push(`projects.${c}`);

    const records = await (Developer as any)
      .includes({ ":projects": ":developers" })
      .where()
      .not({ "developers_projects_projects_join.joined_on": null })
      .group(group.join(","))
      .toArray();
    expect(records.length).toBe(3);
  });

  it("find grouped", async () => {
    const allPosts = await Post.all().where("category_id = 1").joins(":categories");
    const grouped = await Post.all()
      .where("category_id = 1")
      .group("author_id")
      .select("count(posts.id) as posts_count")
      .joins(":categories");
    expect(allPosts.length).toBe(5);
    expect(grouped.length).toBe(2);
  });

  it("find scoped grouped", async () => {
    expect((await categories("general").postsGroupedByTitle).length).toBe(5);
    expect((await categories("technology").postsGroupedByTitle).length).toBe(1);
  });

  it("find scoped grouped having", async () => {
    const activeRecord = projects("active_record");
    const groups = await activeRecord.wellPaidSalaryGroups;
    expect(groups.length).toBe(2);
    assert(groups.every((g: any) => Number(g.salary) > 10000));
  });

  it("get ids", async () => {
    const david = developers("david");
    const jamis = developers("jamis");
    const activeRecord = projects("active_record");
    const actionController = projects("action_controller");
    const davidIds = [...((await (david as any).projectIds) as number[])]
      .map(Number)
      .sort((a, b) => a - b);
    expect(davidIds).toEqual(
      [activeRecord.id, actionController.id].map(Number).sort((a, b) => a - b),
    );
    expect(((await (jamis as any).projectIds) as number[]).map(Number)).toEqual(
      [activeRecord.id].map(Number),
    );
  });

  it("get ids for loaded associations", async () => {
    const developer = developers("david");
    await developer.projects.reload();
    await assertQueriesCount(0, async () => {
      await (developer as any).projectIds;
      await (developer as any).projectIds;
    });
  });

  it("get ids for unloaded associations does not load them", async () => {
    const developer = developers("david");
    const activeRecord = projects("active_record");
    const actionController = projects("action_controller");
    const proxy = developer.projects;
    assertNotPredicate(proxy, (r) => r.loaded);
    const ids = [...((await (developer as any).projectIds) as number[])]
      .map(Number)
      .sort((a, b) => a - b);
    expect(ids).toEqual([activeRecord.id, actionController.id].map(Number).sort((a, b) => a - b));
    assertNotPredicate(proxy, (r) => r.loaded);
  });

  it("assign ids", async () => {
    const activeRecord = projects("active_record");
    const actionController = projects("action_controller");
    const developer = new Developer({ name: "Joe" });
    await (developer as any)
      .association("projects")
      .idsWriter([activeRecord.id, actionController.id]);
    await (developer as any).save();
    await developer.reload();
    expect((await developer.projects).length).toBe(2);
    const ids = [...((await (developer as any).projectIds) as number[])]
      .map(Number)
      .sort((a, b) => a - b);
    expect(ids).toEqual([activeRecord.id, actionController.id].map(Number).sort((a, b) => a - b));
  });

  it("assign ids ignoring blanks", async () => {
    const activeRecord = projects("active_record");
    const actionController = projects("action_controller");
    const developer = new Developer({ name: "Joe" });
    await (developer as any)
      .association("projects")
      .idsWriter([activeRecord.id, null, actionController.id, ""]);
    await (developer as any).save();
    await developer.reload();
    expect((await developer.projects).length).toBe(2);
    const ids = [...((await (developer as any).projectIds) as number[])]
      .map(Number)
      .sort((a, b) => a - b);
    expect(ids).toEqual([activeRecord.id, actionController.id].map(Number).sort((a, b) => a - b));
  });

  it("singular ids are reloaded after collection concat", async () => {
    const student = await Student.create({ name: "Alberto Almagro" });
    await (student as any).lessonIds;
    const lesson = await Lesson.create({ name: "DSI" });
    await student.lessons.push(lesson);
    expect(await (student as any).lessonIds).toContain(lesson.id);
  });

  it("scoped find on through association doesnt return read only records", async () => {
    const post = await Post.find(1);
    const tag = (await (post.tags as any).findBy({ name: "General" })) as Base;

    await assertNothingRaised(async () => {
      await (tag as any).saveBang();
    });
  });

  it("has many through polymorphic has manys works", async () => {
    const prices = (await pirates("redbeard").treasureEstimates).map((e: any) => e.price);
    expect(new Set(prices)).toEqual(new Set(["$10.00", "$20.00"]));
  });

  it("symbols as keys", async () => {
    const developer = new DeveloperWithSymbolsForKeys({ name: "David" });
    const project = new ProjectWithSymbolsForKeys({ name: "Trails Testing" });
    await (project as any).developers.push(developer);
    await (project as any).saveBang();

    expect(await (project as any).developers.size()).toBe(1);
    expect(await (developer as any).projects.size()).toBe(1);
    expect((await (project as any).developers.first()).id).toBe(developer.id);
    expect((await (developer as any).projects.first()).id).toBe(project.id);
  });

  it("dynamic find should respect association include", async () => {
    const category = await Category.find(1);
    const post = await (category.postsWithAuthorsSortedByAuthorId as any).findBy({
      title: "Welcome to the weblog",
    });
    expect(post).toBeTruthy();
  });

  it("count", async () => {
    const david = await Developer.find(1);
    expect(await david.projects.count()).toBe(2);
  });

  it("association proxy transaction method starts transaction in association class", async () => {
    const category = await Category.first();
    const proxy = category!.posts as any;
    const spy = vi.spyOn(Post as any, "transaction");
    try {
      await proxy.transaction(async () => {});
      expect(spy).toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("attributes are being set when initialized from habtm association with where clause", async () => {
    const actionController = projects("action_controller");
    const newDeveloper = (actionController.developers as any).where({ name: "Marcelo" }).build();
    expect(newDeveloper.name).toBe("Marcelo");
  });

  it("attributes are being set when initialized from habtm association with multiple where clauses", async () => {
    const actionController = projects("action_controller");
    const newDeveloper = (actionController.developers as any)
      .where({ name: "Marcelo" })
      .where({ salary: 90000 })
      .build();
    expect(newDeveloper.name).toBe("Marcelo");
    expect(newDeveloper.salary).toBe(90000);
  });

  it("include method in has and belongs to many association should return true for instance added with build", async () => {
    const project = new Project({});
    const proxy = project.developers;
    const developer = proxy.build({});
    expect(await proxy).toContain(developer);
  });

  it("destruction does not error without primary key", async () => {
    const redbeard = pirates("redbeard");
    const george = parrots("george");
    await redbeard.parrots.push(george);
    expect(await george.pirates.count()).toBe(2);
    await (
      await Pirate.includes("parrots")
        .where({ parrot: await redbeard.parrot })
        .find(redbeard.id)
    ).destroy();
    expect(await george.pirates.count()).toBe(1);
    expect(await Pirate.where({ id: redbeard.id })).toEqual([]);
  });

  it("has and belongs to many associations on new records use null relations", async () => {
    const dev = new Developer({});
    const proxy = dev.projects;
    await assertQueriesCount(0, async () => {
      expect(await proxy).toEqual([]);
      expect(await proxy.where({ title: "omg" })).toEqual([]);
      expect(await proxy.pluck("title")).toEqual([]);
      expect(await proxy.count()).toBe(0);
    });
  });

  it("association with validate false does not run associated validation callbacks on create", async () => {
    const richPerson = new RichPerson({});
    const treasure = new Treasure({});
    await treasure.richPeople.push(richPerson);
    await treasure.isValid();

    expect(await treasure.richPeople.size()).toBe(1);
    expect((richPerson as any).first_name ?? null).toBeNull();
  });

  it("association with validate false does not run associated validation callbacks on update", async () => {
    const richPerson = await RichPerson.createBang({});
    const personFirstName = (richPerson as any).first_name;
    expect(personFirstName ?? null).not.toBeNull();

    const treasure = new Treasure({});
    await (treasure as any).richPeople.push(richPerson as any);
    await treasure.isValid();

    expect(await (treasure as any).richPeople.size()).toBe(1);
    expect((richPerson as any).first_name).toBe(personFirstName);
  });

  it("custom join table", async () => {
    expect((Vertex as any)._reflectOnAssociation("sources").joinTable).toBe("edges");
  });

  it("has and belongs to many in a namespaced model pointing to a namespaced model", async () => {
    const magazine = await PublisherMagazine.create({});
    const article = await PublisherArticle.create({});
    await (magazine as any).articles.push(article as any);
    await magazine.save();

    const articles = await (magazine as any).articles.toArray();
    expect(articles.map((a: any) => a.id)).toContain((article as any).id);
  });

  it("has and belongs to many in a namespaced model pointing to a non namespaced model", async () => {
    const article = await PublisherArticle.create({});
    const tag = await Tag.create({});
    await (article as any).tags.push(tag as any);
    await article.save();

    const tags = await (article as any).tags.toArray();
    expect(tags.map((t: any) => t.id)).toContain((tag as any).id);
  });

  it("redefine habtm", async () => {
    const child = new SubDeveloper({ name: "Aredridel", salary: 50000 });
    await child.specialProjects.push(new SpecialProject({ name: "Special Project" }));
    assert(await child.save());
  });

  it("habtm with reflection using class name and fixtures", async () => {
    expect((Developer as any)._reflectOnAssociation("sharedComputers")).not.toBeNull();
    const fixtureSource = await readFile(
      fileURLToPath(new URL("../../fixtures/developers.ts", import.meta.url)),
      "utf-8",
    );
    const index = fixtureSource.includes("sharedComputers")
      ? fixtureSource.indexOf("sharedComputers")
      : null;
    expect(index).not.toBeNull();
    const david = developers("david");
    const sharedComputers = await david.sharedComputers;
    expect((sharedComputers[0] as any).id).toBe((computers("laptop") as any).id);
  });

  it("with symbol class name", () => {
    expect(() => {
      const developer = new DeveloperWithSymbolClassName({});
      void (developer as any).projects;
      void (DeveloperWithSymbolClassName as any)._reflectOnAssociation("projects").klass;
    }).not.toThrow();
  });

  it("alternate database", async () => {
    const professor = await Professor.create({ name: "Plum" });
    const course = await Course.create({ name: "Forensics" });
    expect(await (professor as any).courses.count()).toBe(0);
    await expect((professor as any).courses.push(course)).resolves.not.toThrow();
    expect(await (professor as any).courses.count()).toBe(1);
  });

  it("habtm scope can unscope", async () => {
    const project = new ProjectUnscopingDavidDefaultScope({});
    await (project as any).saveBang();

    const developer = new LazyBlockDeveloperCalledDavid({ name: "Not David" });
    await (developer as any).saveBang();
    await (project as any).developers.push(developer);

    const projs = ProjectUnscopingDavidDefaultScope.includes(":developers").where({
      id: project.id,
    });
    expect(await ((await projs.first())! as any).developers.size()).toBe(1);
  });

  it("preloaded associations size", async () => {
    const firstProjectDirect = await Project.first();
    const preloadedProject = await Project.preload(":salariedDevelopers").first();
    expect(await preloadedProject!.salariedDevelopers.size()).toBe(
      await firstProjectDirect!.salariedDevelopers.size(),
    );

    const includesProject = await Project.includes(":salariedDevelopers")
      .references(":salariedDevelopers")
      .first();
    expect(await includesProject!.salariedDevelopers.size()).toBe(
      await preloadedProject!.salariedDevelopers.size(),
    );

    const developer = await Developer.first();
    const firstProject = await developer!.projects.first();
    const preloadedDeveloper = await Developer.preload({
      ":projects": ":salariedDevelopers",
    }).first();
    const preloadedProjects = await preloadedDeveloper!.projects;
    const preloadedFirstProject = preloadedProjects.find(
      (p: Project) => (p as any).id === (firstProject as any).id,
    );

    assertPredicate(preloadedFirstProject!.salariedDevelopers, (r) => r.loaded);
    expect(await preloadedFirstProject!.salariedDevelopers.size()).toBe(
      await firstProject!.salariedDevelopers.size(),
    );
  });

  it("has and belongs to many is usable with belongs to required by default", async () => {
    await assertDifference(
      async () =>
        Number(await ((await Project.first())! as any).developersRequiredByDefault.size()),
      1,
      null,
      async () => {
        await (await Project.first())!.developersRequiredByDefault.createBang({
          name: "Sean",
          salary: 50000,
        });
      },
    );
  });

  it("association name is the same as join table name", async () => {
    const user = await (User as any).createBang({});
    await expect(user.jobsPool.clear()).resolves.not.toThrow();
  });

  it("has and belongs to many while partial inserts false", async () => {
    const original = Base.partialInserts;
    Base.partialInserts = false;
    try {
      const developer = new Developer({ name: "Mehmet Emin İNAÇ", salary: 50000 });
      await developer.projects.push(new Project({ name: "Bounty" }));
      assert(await developer.save());
    } finally {
      Base.partialInserts = original;
    }
  });

  it("has and belongs to many with belongs to", async () => {
    const sink = await (Sink as any).createBang({
      kitchen: new Kitchen({}),
      sources: [new Source({})],
    });
    expect(await sink.sources.count()).toBe(1);
  });
});

describe("DeprecatedHasAndBelongsToManyAssociationsTest", () => {
  fixtures(["categories"]);

  const model = DATSCategory;
  let category: any;

  beforeEach(async () => {
    category = await model.first();
  });

  it("<association>", async () => {
    await assertNotDeprecatedAssociation("posts", { model }, () => category.posts);

    await assertDeprecatedAssociation(
      "deprecatedPosts",
      { model, context: contextForMethod("deprecatedPosts") },
      async () => {
        expect(await category.deprecatedPosts.order("id").toArray()).toEqual(
          await category.posts.order("id").toArray(),
        );
      },
    );
  });

  it("<association>=", async () => {
    const post = new DATSPost({ title: "Title", body: "Body" });

    await assertNotDeprecatedAssociation("posts", { model }, () => category.setPosts([post]));

    await assertDeprecatedAssociation(
      "deprecatedPosts",
      { model, context: contextForMethod("deprecatedPosts=") },
      () => category.setDeprecatedPosts([post]),
    );
    expect(await category.deprecatedPosts.toArray()).toEqual([post]);
  });

  it("<singular_association>_ids", async () => {
    await assertNotDeprecatedAssociation("posts", { model }, () => category.postIds);

    await assertDeprecatedAssociation(
      "deprecatedPosts",
      { model, context: contextForMethod("deprecatedPostIds") },
      async () => {
        expect(await category.deprecatedPostIds).toEqual(await category.postIds);
      },
    );
  });

  it("<singular_association>_ids=", async () => {
    const post = await DATSPost.createBang({ title: "Title", body: "Body" });

    await assertNotDeprecatedAssociation("posts", { model }, () => category["postIds="]([post.id]));

    await assertDeprecatedAssociation(
      "deprecatedPosts",
      { model, context: contextForMethod("deprecatedPostIds=") },
      () => category["deprecatedPostIds="]([post.id]),
    );
    expect(await category.deprecatedPostIds).toEqual([post.id]);
  });
});
