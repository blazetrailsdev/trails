import type { Preloaded } from "@blazetrails/activerecord";
import type { Book } from "../models/book.ts";
import { Genre } from "../models/genre.ts";
import { ApplicationController } from "./application-controller.ts";

export class GenresController extends ApplicationController {
  declare genres: Genre[];
  declare genre: Genre;
  declare books: Preloaded<Book, "author">[];

  async index(): Promise<void> {
    this.genres = await Genre.order("name").toArray();
  }

  async show(): Promise<void> {
    this.genre = await Genre.find(this.params.expect("id"));
    this.books = (await this.genre.books.includes("author").order("title").toArray()) as Preloaded<
      Book,
      "author"
    >[];
  }
}
