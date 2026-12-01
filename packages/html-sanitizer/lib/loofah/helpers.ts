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

export const ClassMethods = {
  fullSanitizer(): FullSanitizer {
    return (_fullSanitizer ??= new FullSanitizer());
  },

  safeListSanitizer(): SafeListSanitizer {
    return (_safeListSanitizer ??= new SafeListSanitizer());
  },

  whiteListSanitizer(): SafeListSanitizer {
    warn("warning: white_list_sanitizer is deprecated, please use safe_list_sanitizer instead.");
    return ClassMethods.safeListSanitizer();
  },
};

let _fullSanitizer: FullSanitizer | undefined;
let _safeListSanitizer: SafeListSanitizer | undefined;

export const Helpers = {
  stripTags(stringOrIo: string): string {
    return Loofah.html4Fragment(stringOrIo).text;
  },

  sanitize(stringOrIo: string): string {
    const loofahFragment = Loofah.html4Fragment(stringOrIo);
    ScrubBehavior.Node.scrubBang(loofahFragment, "strip");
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
    ClassMethods: {
      fullSanitizer(): FullSanitizer {
        return (_fullSanitizer ??= new Helpers.ActionView.FullSanitizer());
      },

      safeListSanitizer(): SafeListSanitizer {
        return (_safeListSanitizer ??= new Helpers.ActionView.SafeListSanitizer());
      },

      whiteListSanitizer(): SafeListSanitizer {
        warn(
          "warning: white_list_sanitizer is deprecated, please use safe_list_sanitizer instead.",
        );
        return Helpers.ActionView.ClassMethods.safeListSanitizer();
      },
    },

    FullSanitizer,
    SafeListSanitizer,
    WhiteListSanitizer: SafeListSanitizer,
  },
};
