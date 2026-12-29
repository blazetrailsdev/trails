import { Base } from "@blazetrails/activerecord";

export class Author extends Base {
  static {
    this.hasMany("posts");
    this.hasMany("friendships");
    this.hasMany("friends", { through: "friendships" });
    this.hasMany("editors", { through: "posts" });
  }

  async friendName(): Promise<string | undefined> {
    const friend: Author | null = await this.friends.first();
    // @ts-expect-error the source reflection's class is Author, which has no headline
    friend?.headline();
    const editor: Author | null = await this.editors.first();
    return friend?.name ?? editor?.name;
  }
}
