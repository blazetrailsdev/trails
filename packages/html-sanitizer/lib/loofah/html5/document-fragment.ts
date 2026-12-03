import { HTML5 } from "@blazetrails/nokogiri";
import { include, type Included } from "@blazetrails/ruby-compat/include";

import { HtmlFragmentBehavior, TextBehavior } from "../concerns.js";
import type { TextBehaviorOptions } from "../concerns.js";

export class DocumentFragment extends HTML5.DocumentFragment {
  declare scrubBang: (scrubber: unknown) => this;
  declare text: (options?: TextBehaviorOptions) => string;
  declare innerText: (options?: TextBehaviorOptions) => string;
  declare toStr: (options?: TextBehaviorOptions) => string;
  declare toText: (options?: TextBehaviorOptions) => string;
  declare serializeRoot: Included<typeof HtmlFragmentBehavior>["serializeRoot"];
  declare static parse: (tags: unknown, encoding?: string | null) => DocumentFragment;
  declare static documentKlass: (typeof HtmlFragmentBehavior.ClassMethods)["documentKlass"];
}

include(DocumentFragment, TextBehavior);
include(DocumentFragment, HtmlFragmentBehavior);
