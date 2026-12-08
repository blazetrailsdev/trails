import type { Preloaded } from "@blazetrails/activerecord";
import { Book } from "../models/book.ts";
import type { Review } from "../models/review.ts";
import { ApplicationController } from "./application-controller.ts";

export class ReviewsController extends ApplicationController {
  static {
    this.beforeAction(":_requireReader");
    this.beforeAction(":_setBook");
  }

  declare book: Preloaded<Book, "author" | "genre">;
  declare reviews: Preloaded<Review, "reader">[];
  declare review: Preloaded<Review, "reader">;

  async create(): Promise<void> {
    this.review = this.book.reviews.build(
      this.params.expect({ review: ["rating", "body"] }).merge({ reader: this.currentReader }),
    ) as Preloaded<Review, "reader">;
    if (await this.review.save()) {
      await this.redirectTo(this.book, { notice: "Thanks for your review.", status: ":see_other" });
    } else {
      this.reviews = (await this.book.reviews
        .includes("reader")
        .order({ created_at: "desc" })
        .toArray()) as Preloaded<Review, "reader">[];
      await this.render("books/show", { status: ":unprocessable_content" });
    }
  }

  async destroy(): Promise<void> {
    const review = await this.currentReader!.reviews.find(this.params.expect("id"));
    await review.destroy();
    await this.redirectTo(this.book, { notice: "Review removed.", status: ":see_other" });
  }

  private async _setBook(): Promise<void> {
    this.book = (await Book.includes("author", "genre").find(
      this.params.expect("book_id"),
    )) as Preloaded<Book, "author" | "genre">;
  }
}
