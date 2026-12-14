import { JSON } from "@blazetrails/ruby-compat/json";
import { Dalli } from "./dalli.js";

export const JSONSerializer = {
  dump(value: unknown): string {
    return JSON.generate(value);
  },

  load(data: string | Uint8Array): unknown {
    return JSON.parse(data);
  },
};

Dalli.JSONSerializer = JSONSerializer;
