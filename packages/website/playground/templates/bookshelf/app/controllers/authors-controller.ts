import type { Preloaded } from "@blazetrails/activerecord";
import type { Book } from "../models/book.ts";
import { Author } from "../models/author.ts";
import { ApplicationController } from "./application-controller.ts";

export class AuthorsController extends ApplicationController {
  declare authors: Author[];
  declare author: Author;
  declare books: Preloaded<Book, "author">[];

  async index(): Promise<void> {
    this.authors = await Author.order("name").toArray();
  }

  async show(): Promise<void> {
    this.author = await Author.find(this.params.expect("id"));
    this.books = (await this.author.books
      .includes("author")
      .order("published_year")
      .toArray()) as Preloaded<Book, "author">[];
  }
}
