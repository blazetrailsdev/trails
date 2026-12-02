import { ActionController } from "@blazetrails/actionpack";
import { Post } from "../models/post.js";

export class PostsController extends ActionController.Base {
  async index(): Promise<void> {
    const posts = await Post.limit(20);
    await this.render({ json: posts.map((post) => post.asJson({ only: ["title"] })) });
  }

  async show(): Promise<void> {
    const post = await Post.find(this.params.expect("id"));
    await this.render({ json: post.asJson({ only: ["title", "body"] }) });
  }
}
