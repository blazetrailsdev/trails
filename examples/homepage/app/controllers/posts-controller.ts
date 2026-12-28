import { ApplicationController } from "./application-controller.ts";
import { Post } from "../models/post.ts";
import { User } from "../models/user.ts";
export class PostsController extends ApplicationController {
  declare currentUser: User;
  declare post: Post;
  static {
    this.beforeAction(":setCurrentUser", { only: ["create"] });
    this.beforeAction(":setPost", { only: ["show", "publish"] });
  }
  async show(): Promise<void> {
    await this.freshWhen(this.post);
  }
  async create(): Promise<void> {
    const post = await Post.create(this.postParams().merge({ author: this.currentUser }));
    if (post.isPersisted()) {
      await this.redirectTo(post, { notice: "Post published." });
    } else {
      await this.render({
        json: { errors: post.errors.fullMessages },
        status: ":unprocessable_content",
      });
    }
  }
  async publish(): Promise<void> {
    await this.post.update({ status: "published" });
    await this.redirectTo(this.post);
  }
  private postParams() {
    return this.params.expect({ post: ["title", "body", "coverImage"] });
  }
  private async setCurrentUser(): Promise<void> {
    this.currentUser = await User.find(await this.session.get("user_id"));
  }
  private async setPost(): Promise<void> {
    this.post = await Post.withRichTextBody()
      .withAttachedCoverImage()
      .find(this.params.expect("id"));
  }
}
