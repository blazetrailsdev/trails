import { Tag } from "../models/tag.ts";
import { ApplicationController } from "./application-controller.ts";

export class TagsController extends ApplicationController {
  declare tag: Tag;

  async show(): Promise<void> {
    this.tag = await Tag.find(this.params.expect("id"));
  }
}
