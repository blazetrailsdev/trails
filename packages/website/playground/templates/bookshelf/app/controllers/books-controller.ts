import type { Preloaded } from "@blazetrails/activerecord";
import { Book } from "../models/book.ts";
import { Review } from "../models/review.ts";
import { ApplicationController } from "./application-controller.ts";

export class BooksController extends ApplicationController {
  declare query: string;
  declare books: Preloaded<Book, "author" | "genre">[];
  declare topRated: Preloaded<Book, "author">[];
  declare book: Preloaded<Book, "author" | "genre">;
  declare reviews: Preloaded<Review, "reader">[];
  declare review: Review;

  async index(): Promise<void> {
    this.query = String(this.params.get("q") ?? "").trim();
    const books = this.query === "" ? Book.all() : Book.search(this.query);
    this.books = (await books.includes("author", "genre").order("title").toArray()) as Preloaded<
      Book,
      "author" | "genre"
    >[];
    this.topRated =
      this.query === ""
        ? ((await Book.topRated().includes("author").limit(5).toArray()) as Preloaded<
            Book,
            "author"
          >[])
        : [];
  }

  async show(): Promise<void> {
    this.book = (await Book.includes("author", "genre").find(
      this.params.expect("id"),
    )) as Preloaded<Book, "author" | "genre">;
    this.reviews = (await this.book.reviews
      .includes("reader")
      .order({ created_at: "desc" })
      .toArray()) as Preloaded<Review, "reader">[];
    this.review = new Review({ rating: 5 });
  }
}
