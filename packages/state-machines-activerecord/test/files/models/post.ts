import { Base } from "@blazetrails/activerecord";
import { extend } from "@blazetrails/ruby-compat/include";
import { MacroMethods } from "@blazetrails/state-machines";
import "@blazetrails/state-machines-activerecord";
import { createTable } from "../../test-helper.js";

export async function createPostsTable(): Promise<void> {
  await createTable(Post.tableName, (t) => {
    t.string("title");
    t.string("content");
    t.string("state");
  });
  await Post.resetColumnInformation();
  await Post.loadSchema();
}

export class Post extends Base {
  static override tableName = "state_machines_posts";

  declare state: string | null;
}
extend(Post, MacroMethods);
(Post as any).stateMachine({ initial: "draft" });
