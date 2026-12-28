import { DescendantsTracker } from "@blazetrails/activesupport";
import type { CollectionAssociation } from "../../../lib/associations/collection-association.js";
import { describe, it, expect } from "vitest";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Marshal } from "@blazetrails/ruby-compat/marshal";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Base, CollectionProxy } from "../../../lib/index.js";
import { HasMany } from "../../../lib/associations/builder/has-many.js";

import { fixtures } from "../../support/use-fixtures.js";
import { Post } from "../../models/post.js";
import { Comment, OopsError } from "../../models/comment.js";
import { Developer } from "../../models/developer.js";
import { Project } from "../../models/project.js";

constSet(TopLevel, "Post", Post);
constSet(TopLevel, "Comment", Comment);
constSet(TopLevel, "Developer", Developer);
DescendantsTracker.registerSubclass(Base, Developer);
constSet(TopLevel, "Project", Project);

describe("AssociationsExtensionsTest", () => {
  const { posts, comments, developers, projects } = fixtures([
    "posts",
    "comments",
    "developers",
    "projects",
    "developersProjects",
  ]);
  it("extension on has many", async () => {
    const proxy = posts("welcome").comments as unknown as {
      findMostRecent: () => Promise<Base | null>;
    };
    expect((await proxy.findMostRecent())!.id).toBe(comments("more_greetings").id);
  });

  it("proxy association after scoped", async () => {
    const post = posts("welcome");
    const proxy = post.comments as unknown as CollectionProxy & {
      theAssociation: () => unknown;
    };
    expect(post.association("comments")).toBe(proxy.theAssociation());
    const scoped = proxy.where("1=1") as unknown as { theAssociation: () => unknown };
    expect(post.association("comments")).toBe(scoped.theAssociation());
  });

  it("extension with dirty target", async () => {
    const proxy = posts("welcome").comments as unknown as CollectionProxy & {
      withContent: (content: string) => Promise<Base | null>;
    };
    const comment = proxy.build({ body: "New comment" });
    expect(await proxy.withContent("New comment")).toBe(comment);
  });

  it("extension with scopes", async () => {
    const post = posts("welcome");
    const offsetScoped = (post.comments as any).offset(1) as {
      findMostRecent: () => Promise<Base | null>;
    };
    expect((await offsetScoped.findMostRecent())!.id).toBe(comments("greetings").id);
    const namedScoped = (post.comments as any).notAgain() as {
      findMostRecent: () => Promise<Base | null>;
    };
    expect((await namedScoped.findMostRecent())!.id).toBe(comments("greetings").id);
  });

  it("extension on habtm", async () => {
    const proxy = developers("david").projects as unknown as {
      findMostRecent: () => Promise<Base | null>;
    };
    expect((await proxy.findMostRecent())!.id).toBe(projects("action_controller").id);
  });

  it("named extension on habtm", async () => {
    const proxy = developers("david").projectsExtendedByName as unknown as {
      findMostRecent: () => Promise<Base | null>;
    };
    expect((await proxy.findMostRecent())!.id).toBe(projects("action_controller").id);
  });

  it("named two extensions on habtm", async () => {
    const proxy = (
      developers("david").association("projectsExtendedByNameTwice") as CollectionAssociation
    ).reader as unknown as {
      findMostRecent: () => Promise<Base | null>;
      findLeastRecent: () => Promise<Base | null>;
    };
    expect((await proxy.findMostRecent())!.id).toBe(projects("action_controller").id);
    expect((await proxy.findLeastRecent())!.id).toBe(projects("active_record").id);
  });

  it("named extension and block on habtm", async () => {
    const proxy = (
      developers("david").association("projectsExtendedByNameAndBlock") as CollectionAssociation
    ).reader as unknown as {
      findMostRecent: () => Promise<Base | null>;
      findLeastRecent: () => Promise<Base | null>;
    };
    expect((await proxy.findMostRecent())!.id).toBe(projects("action_controller").id);
    expect((await proxy.findLeastRecent())!.id).toBe(projects("active_record").id);
  });

  it("association with default scope", async () => {
    const proxy = posts("welcome").comments as unknown as {
      destroyAll: () => never;
    };
    expect(() => proxy.destroyAll()).toThrow(OopsError);
  });

  it("marshalling extensions", async () => {
    type Extended = CollectionProxy & { findMostRecent: () => Promise<Base | null> };
    const david = developers("david");
    expect(
      projects("action_controller").equals(
        await (david.projects as unknown as Extended).findMostRecent(),
      ),
    ).toBe(true);

    const marshalled = Marshal.dump(david);

    expect(david.association("projects").reflection).not.toBeNull();

    const davidToo = Marshal.load(marshalled) as Developer;
    expect(
      projects("action_controller").equals(
        await (davidToo.projects as unknown as Extended).findMostRecent(),
      ),
    ).toBe(true);
  });

  it("marshalling named extensions", async () => {
    type Extended = CollectionProxy & { findMostRecent: () => Promise<Base | null> };
    let david = developers("david");
    expect(
      projects("action_controller").equals(
        await (david.projectsExtendedByName as unknown as Extended).findMostRecent(),
      ),
    ).toBe(true);

    const marshalled = Marshal.dump(david);
    david = Marshal.load(marshalled) as Developer;

    expect(
      projects("action_controller").equals(
        await (david.projectsExtendedByName as unknown as Extended).findMostRecent(),
      ),
    ).toBe(true);
  });

  it("extension name", () => {
    class Developer extends Base {}
    class BusinessDeveloper extends Base {}
    HasMany["defineExtensions"](Developer, "associationName", () => {});
    HasMany["defineExtensions"](BusinessDeveloper, "associationName", () => {});
    expect(
      (Developer as unknown as Record<string, unknown>).AssociationNameAssociationExtension,
    ).toBeTruthy();
    expect(
      (BusinessDeveloper as unknown as Record<string, unknown>).AssociationNameAssociationExtension,
    ).toBeTruthy();
  });
});
