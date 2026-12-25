export class Noop {
  static async instrument<T>(
    _name: string,
    payload: Record<string, unknown> = {},
    block?: (payload: Record<string, unknown>) => T | Promise<T>,
  ): Promise<T | null> {
    return block ? await block(payload) : null;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Noop, null, "Flipper::Instrumenters::Noop"]]);
