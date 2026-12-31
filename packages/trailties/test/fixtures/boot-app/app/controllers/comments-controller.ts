import { ApplicationController } from "./application-controller.ts";
import { Comment } from "../models/comment.ts";

export class CommentsController extends ApplicationController {
  async new(): Promise<void> {
    await this.render({ template: "comments/new", locals: { comment: new Comment() } });
  }
}
