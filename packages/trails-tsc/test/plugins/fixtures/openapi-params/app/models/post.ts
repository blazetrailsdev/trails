import { Base } from "../../../../../../../activerecord/lib/base.js";
import type { Float } from "@blazetrails/ruby-compat/numeric";

export class Post extends Base {
  declare id: number;
  declare slug: string;
  declare authorId: number;
  declare price: Float;
}
