import { Base } from "../../../../../../../activerecord/lib/base.js";

export class Post extends Base {
  declare id: number;
  declare slug: string;
  declare authorId: number;
}
