import { ApplicationRecord } from "./application-record.ts";
import type { User } from "./user.ts";

export class Search extends ApplicationRecord {
  declare query: string;
  declare user: Promise<User>;

  static {
    this.belongsTo("user");

    this.afterCreate(":trimRecentSearches");

    this.scope("ordered", function () {
      return this.order({ updated_at: "desc" });
    });
  }

  static async record(query: string): Promise<void> {
    await (await this.findOrCreateBy({ query }))!.touch();
  }

  private async trimRecentSearches(): Promise<void> {
    const searches = (await this.user).searches;
    await searches
      .excluding(
        (searches as unknown as { ordered(): { limit(n: number): unknown } }).ordered().limit(10),
      )
      .destroyAll();
  }
}
