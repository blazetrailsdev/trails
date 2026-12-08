import type { Preloaded } from "@blazetrails/activerecord";
import type { Book } from "../models/book.ts";
import { Tag } from "../models/tag.ts";
import { ApplicationController } from "./application-controller.ts";

export class TagsController extends ApplicationController {
  declare tag: Tag;
  declare books: Preloaded<Book, "author">[];

  async show(): Promise<void> {
    this.tag = await Tag.find(this.params.expect("id"));
    this.books = (await this.tag.books.includes("author").order("title").toArray()) as Preloaded<
      Book,
      "author"
    >[];
  }
}
