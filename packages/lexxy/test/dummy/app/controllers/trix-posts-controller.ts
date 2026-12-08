import { ActionText } from "@blazetrails/actiontext";
import { isPresent } from "@blazetrails/activesupport";
import { constSet, TopLevel } from "@blazetrails/ruby-compat";
import { Lexxy } from "../../../../lib/lexxy.js";
import { Post } from "../models/post.js";
import { ApplicationController } from "./application-controller.js";

interface TrixPostsRoutes {
  trixPostPath(post: Post): string;
}

interface EditorAdapter {
  Editor: { TrixEditor: new () => { asCanonical(fragment: unknown): { toHtml(): string } } };
}

export class TrixPostsController extends ApplicationController {
  declare post: Post;

  static {
    this.beforeAction(":_setPost", { only: ["show", "edit", "update"] });
    this.beforeAction(":_canonicalizeTrixBody", { only: ["create", "update"] });
  }

  new(): void {
    this.post = new Post();
  }

  async create(): Promise<void> {
    this.post = new Post();
    await this.post.setAttributes(this._postParams());

    if (await this.post.save()) {
      await this.redirectTo((this as unknown as TrixPostsRoutes).trixPostPath(this.post), {
        notice: "Post was successfully created.",
      });
    } else {
      await this.render("new", { status: ":unprocessable_entity" });
    }
  }

  show(): void {}

  edit(): void {}

  async update(): Promise<void> {
    if (await this.post.update(this._postParams())) {
      await this.redirectTo((this as unknown as TrixPostsRoutes).trixPostPath(this.post), {
        notice: "Post was successfully updated.",
        status: ":see_other",
      });
    } else {
      await this.render("edit", { status: ":unprocessable_entity" });
    }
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

  /** @internal */
  _canonicalizeTrixBody(): void {
    if (!(Lexxy.isSupportsEditorAdapter() && isPresent(this.params.dig("post", "body")))) return;

    const trixEditor = new (ActionText as unknown as EditorAdapter).Editor.TrixEditor();
    const fragment = ActionText.Fragment!.wrap(
      (this.params.get("post") as typeof this.params).get("body"),
    );
    (this.params.get("post") as typeof this.params).set(
      "body",
      trixEditor.asCanonical(fragment).toHtml(),
    );
  }
}
constSet(TopLevel, "TrixPostsController", TrixPostsController);
