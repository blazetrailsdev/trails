import { warn } from "@blazetrails/ruby-compat/kernel-warn";

import { Loofah } from "../loofah.js";
import { ScrubBehavior } from "./concerns.js";
import { Scrub } from "./html5/scrub.js";

export class FullSanitizer {
  sanitize(html: string, ..._args: unknown[]): string {
    return Helpers.stripTags(html);
  }
}

export class SafeListSanitizer {
  sanitize(html: string, ..._args: unknown[]): string {
    return Helpers.sanitize(html);
  }

  sanitizeCss(styleString: string, ..._args: unknown[]): string {
    return Helpers.sanitizeCss(styleString);
  }
}

interface ClassMethodsHost {
  _fullSanitizer?: FullSanitizer;
  _safeListSanitizer?: SafeListSanitizer;
  safeListSanitizer(): SafeListSanitizer;
}

export const ClassMethods = {
  fullSanitizer(this: ClassMethodsHost): FullSanitizer {
    return (this._fullSanitizer ??= new FullSanitizer());
  },

  safeListSanitizer(this: ClassMethodsHost): SafeListSanitizer {
    return (this._safeListSanitizer ??= new SafeListSanitizer());
  },

  whiteListSanitizer(this: ClassMethodsHost): SafeListSanitizer {
    warn("warning: white_list_sanitizer is deprecated, please use safe_list_sanitizer instead.");
    return this.safeListSanitizer();
  },
};

export const Helpers = {
  stripTags(stringOrIo: string): string {
    return Loofah.html4Fragment(stringOrIo).text;
  },

  sanitize(stringOrIo: string): string {
    const loofahFragment = Loofah.html4Fragment(stringOrIo);
    ScrubBehavior.Node.scrubBang.call(loofahFragment, "strip");
    loofahFragment.xpath("./form").each((node) => node.remove());
    return loofahFragment.toString();
  },

  sanitizeCss(styleString: string): string {
    return Scrub.scrubCss(styleString);
  },

  removeExtraneousWhitespace(string: string): string {
    return Loofah.removeExtraneousWhitespace(string);
  },

  ActionView: {
    ClassMethods,

    FullSanitizer,
    SafeListSanitizer,
    /** @missingRailsCall deprecate_constant — PERMANENT */
    WhiteListSanitizer: SafeListSanitizer,
  },
};

Loofah.Helpers = Helpers;
