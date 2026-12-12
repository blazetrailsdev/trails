import { DescendantsTracker } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Base } from "../../../lib/base.js";
import { DATS } from "./namespace.js";

export class DATSAuthorFavorite extends Base {
  static {
    constSet(DATS, "AuthorFavorite", this);
    DescendantsTracker.registerSubclass(Base, this);
  }
}
