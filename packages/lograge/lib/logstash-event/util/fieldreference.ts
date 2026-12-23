import { constSet } from "@blazetrails/ruby-compat/include";
import { LogStash } from "../namespace.js";
import { hashAref } from "@blazetrails/ruby-compat/hash";
import { toI } from "@blazetrails/ruby-compat/numeric";

type FieldBlock = (e: Record<string, unknown>, key: string) => unknown;

type FieldLambda = (e: unknown, block?: FieldBlock) => unknown;

const _fieldevalCache = new Map<string, FieldLambda>();

export function compile(str: string): FieldLambda {
  if (!str.startsWith("[")) {
    return (e, block) => {
      if (block) return block(e as Record<string, unknown>, str);
      return hashAref(e as object, str);
    };
  }

  const selectors = str.match(/(?<=\[).+?(?=\])/g) ?? [];
  return (e, block) => {
    for (const [i, tok] of selectors.entries()) {
      const last = i === selectors.length - 1;
      if (last && block) return block(e as Record<string, unknown>, tok);

      if (Array.isArray(e)) {
        e = e.at(Number(toI(tok)));
      } else {
        e = hashAref(e as object, tok);
      }
      if (e == null) return null;
    }
    return e;
  };
}

export function exec(str: string, obj: unknown, block?: FieldBlock): unknown {
  let lambda = _fieldevalCache.get(str);
  if (!lambda) _fieldevalCache.set(str, (lambda = compile(str)));
  return lambda(obj, block);
}

export const FieldReference = { name: "LogStash::Util::FieldReference", compile, exec };
constSet(LogStash.Util, "FieldReference", FieldReference);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => FieldReference, null, "LogStash::Util::FieldReference"]]);
