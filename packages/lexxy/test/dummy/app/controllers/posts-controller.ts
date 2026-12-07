import { constSet, TopLevel } from "@blazetrails/ruby-compat";
import { Post } from "../models/post.js";
import { ApplicationController } from "./application-controller.js";

export class PostsController extends ApplicationController {
  declare posts: unknown;
  declare post: Post;

  static {
    this.beforeAction(":_setPost", { only: ["show", "edit", "update", "destroy"] });
  }

  index(): void {
    this.posts = Post.all();
  }

  show(): void {}

  new(): void {
    this.post = new Post();
  }

  edit(): void {}

  async create(): Promise<void> {
    this.post = new Post();
    await this.post.setAttributes(this._postParams());

    if (await this.post.save()) {
      await this.redirectTo(this.post, { notice: "Post was successfully created." });
    } else {
      await this.render("new", { status: ":unprocessable_entity" });
    }
  }

  async update(): Promise<void> {
    if (await this.post.update(this._postParams())) {
      if (this.params.get("refresh") != null) {
        await this.redirectBackOrTo(this.post as unknown as string);
      } else {
        await this.redirectTo(this.post, {
          notice: "Post was successfully updated.",
          status: ":see_other",
        });
      }
    } else {
      await this.render("edit", { status: ":unprocessable_entity" });
    }
  }

  async destroy(): Promise<void> {
    await this.post.destroyBang();
    await this.redirectTo((this as unknown as { postsPath(): string }).postsPath(), {
      notice: "Post was successfully destroyed.",
      status: ":see_other",
    });
  }

  /** @internal */
  async _setPost(): Promise<void> {
    this.post = await Post.find(this.params.get("id"));
    await this.post.richTextBody;
  }

  /** @internal */
  _postParams() {
    return (this.params.require("post") as typeof this.params).permit("title", "body");
  }
}
constSet(TopLevel, "PostsController", PostsController);
