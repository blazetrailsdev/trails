import { ApplicationRecord } from "./application-record.ts";

export class Book extends ApplicationRecord {
  static {
    this.belongsTo("author", { counterCache: true });
    this.belongsTo("genre", { counterCache: true });
    this.hasMany("reviews", { dependent: "destroy" });
    this.hasMany("shelvings", { dependent: "destroy" });
    this.hasMany("taggings", { dependent: "destroy" });
    this.hasMany("tags", { through: "taggings" });
    this.validates("title", { presence: true });
    this.validates("gutenberg_id", { presence: true, uniqueness: true });
    this.validates("published_year", { numericality: { onlyInteger: true } });
    this.scope("search", function (query: string) {
      const q = `%${this.sanitizeSqlLike(query)}%`;
      return this.joins(":author").where(
        "books.title LIKE ? ESCAPE '\\' OR authors.name LIKE ? ESCAPE '\\'",
        q,
        q,
      );
    });
    this.scope("topRated", function () {
      return this.where("reviews_count > 0").order({
        average_rating: "desc",
        reviews_count: "desc",
      });
    });
  }

  gutenbergUrl(): string {
    return `https://www.gutenberg.org/ebooks/${this.gutenberg_id}`;
  }

  async refreshRating(): Promise<void> {
    const average = await this.reviews.average("rating");
    await this.updateColumn("average_rating", average);
  }
}
