export class CleanElement {
  static readonly FOREIGN_NAMESPACE_ROOTS: Readonly<Record<string, string>> = Object.freeze({
    "http://www.w3.org/1998/Math/MathML": "math",
    "http://www.w3.org/2000/svg": "svg",
  });
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => CleanElement, null, "Sanitize::Transformers::CleanElement"]]);
