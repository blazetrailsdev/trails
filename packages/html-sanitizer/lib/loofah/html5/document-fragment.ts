import { HTML5 } from "@blazetrails/nokogiri";
import { include, type Included } from "@blazetrails/ruby-compat/include";

import { HtmlFragmentBehavior } from "../concerns.js";

export class DocumentFragment extends HTML5.DocumentFragment {
  declare scrubBang: (scrubber: unknown) => this;
  declare serializeRoot: Included<typeof HtmlFragmentBehavior>["serializeRoot"];
  declare static parse: (tags: unknown, encoding?: string | null) => DocumentFragment;
  declare static documentKlass: (typeof HtmlFragmentBehavior.ClassMethods)["documentKlass"];
}

include(DocumentFragment, HtmlFragmentBehavior);
