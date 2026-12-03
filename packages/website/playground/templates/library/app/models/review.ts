import { ApplicationRecord } from "./application-record.ts";
import type { Book } from "./book.ts";

export class Review extends ApplicationRecord {
  static {
    this.belongsTo("book", { counterCache: true });
    this.belongsTo("reader");
    this.validates("rating", {
      numericality: {
        onlyInteger: true,
        greaterThanOrEqualTo: 1,
        lessThanOrEqualTo: 5,
      },
    });
    this.validates("body", { length: { maximum: 5000 } });
    this.validates("reader_id", {
      uniqueness: { scope: "book_id", message: "has already reviewed this book" },
    });
    this.afterSave(async (review: Review) => ((await review.book) as Book).refreshRating());
    this.afterDestroy(async (review: Review) => ((await review.book) as Book).refreshRating());
  }

  stars(): string {
    return "★".repeat(this.rating) + "☆".repeat(5 - this.rating);
  }
}
