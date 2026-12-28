import { ApplicationMailer } from "./application-mailer.ts";
import type { Post } from "../models/post.ts";
export class PostMailer extends ApplicationMailer {
  declare post: Post;
  async published(post: Post): Promise<void> {
    this.post = post;
    await post.richTextBody;
    const author = await post.author;
    await this.mail({ to: author.email, subject: `New post: ${post.title}` });
  }
}
