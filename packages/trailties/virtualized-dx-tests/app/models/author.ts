import { Base } from "@blazetrails/activerecord";

export class Author extends Base {
  static {
    this.hasMany("posts");
    this.hasMany("friendships");
    this.hasMany("friends", { through: "friendships" });
  }

  async friendName(): Promise<string | undefined> {
    const friend: Author | null = await this.friends.first();
    // @ts-expect-error the source reflection's class is Author, which has no headline
    friend?.headline();
    return friend?.name;
  }
}
