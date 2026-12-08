import { Book } from "../models/book.ts";
import { Review } from "../models/review.ts";
import { ApplicationController } from "./application-controller.ts";

export class BooksController extends ApplicationController {
  declare query: string;
  declare books: Book[];
  declare topRated: Book[];
  declare book: Book;
  declare review: Review;

  async index(): Promise<void> {
    this.query = String(this.params.get("q") ?? "").trim();
    const books = this.query === "" ? Book.all() : Book.search(this.query);
    this.books = await books.includes("author", "genre").order("title").toArray();
    this.topRated =
      this.query === "" ? await Book.topRated().includes("author").limit(5).toArray() : [];
  }

  async show(): Promise<void> {
    this.book = await Book.includes("author", "genre").find(this.params.expect("id"));
    this.review = new Review({ rating: 5 });
  }
}
