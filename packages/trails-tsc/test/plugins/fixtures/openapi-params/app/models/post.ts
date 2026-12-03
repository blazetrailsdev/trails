export class Post {
  declare id: number;
  declare slug: string;
  static find(_id: number): Post {
    return new Post();
  }
  static findBy(attributes: { id?: number; slug?: string }): Post | null {
    return attributes.slug === undefined ? null : new Post();
  }
}
