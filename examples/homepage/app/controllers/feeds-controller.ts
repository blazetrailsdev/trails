import { ApplicationController } from "./application-controller.ts";
import { Post } from "../models/post.ts";
export class FeedsController extends ApplicationController {
  async show(): Promise<void> {
    const posts = await Post.limit(20);
    await this.render({
      json: posts.map((post) => post.asJson({ only: ["title"] })),
    });
  }
}
