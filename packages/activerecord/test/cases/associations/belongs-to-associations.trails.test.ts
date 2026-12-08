import { describe, it, expect } from "vitest";
import { IsolatedExecutionState } from "@blazetrails/activesupport";
import { StrictLoadingViolationError } from "../../../lib/errors.js";
import { Post } from "../../models/post.js";
import { Author } from "../../models/author.js";
import { Base } from "../../../lib/index.js";
import { fixtures } from "../../support/use-fixtures.js";
import { Developer } from "../../models/developer.js";

describe("BelongsToAssociationsTest", () => {
  const { developers } = fixtures(["developers"]);

  it("default with required association", async () => {
    const david = await Developer.find(developers("david").id);
    const jamis = await Developer.find(developers("jamis").id);

    // eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
    class TempDefault extends Base {
      static tableName = "ships";
      static {
        this.belongsTo("developer", {
          default: () => Developer.first(),
          optional: false,
          inverseOf: false,
        });
      }
    }
    // eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
    interface TempDefault {
      get developer(): Developer | null | Promise<Developer | null>;
      set developer(value: Developer | null);
    }

    let ship = await TempDefault.create({});
    expect((await ship.developer)!.id).toBe(david.id);

    ship = await TempDefault.create({ developer: jamis });
    expect((await ship.developer)!.id).toBe(jamis.id);
  });
});

describe("BelongsToAssociationsTest reader while a view renders", () => {
  const { posts } = fixtures(["posts", "authors"]);

  function rendering<T>(block: () => T): T {
    return IsolatedExecutionState.fork("action_view_rendering_template", () => {
      IsolatedExecutionState.set("action_view_rendering_template", "app/views/posts/show.html.tse");
      return block();
    });
  }

  it("raises with the controller code that loads an unloaded reader", async () => {
    const post = await Post.find(posts("welcome").id);
    expect(() => rendering(() => post.author)).toThrow(StrictLoadingViolationError);
    expect(() => rendering(() => post.author)).toThrow(
      'Post#author is not loaded, and app/views/posts/show.html.tse cannot wait for it. Load it in the controller before rendering: add .includes("author") to the query that loads the Post, or await record.author in the action.',
    );
  });

  it("reads a preloaded reader", async () => {
    const post = await Post.includes("author").find(posts("welcome").id);
    expect(rendering(() => (post.author as Author).name)).toBe("David");
  });
});
