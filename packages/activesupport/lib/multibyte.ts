import { deprecator } from "./deprecator.js";
import { Chars } from "./multibyte/chars.js";

export namespace Multibyte {
  let _proxyClass: typeof Chars | null = null;

  export function setProxyClass(klass: typeof Chars): void {
    deprecator().warn(
      "ActiveSupport::Multibyte.proxy_class= is deprecated and will be removed in Rails 8.2. " +
        "Use normal string methods instead.",
    );
    _proxyClass = klass;
  }

  export function proxyClass(): typeof Chars {
    return (_proxyClass ||= Chars);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Multibyte, null, "ActiveSupport::Multibyte"]]);
