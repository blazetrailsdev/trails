import { union } from "@blazetrails/ruby-compat/array";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";
import { isPlainHash } from "@blazetrails/ruby-compat/object";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { hashAset } from "@blazetrails/ruby-compat/hash";
import { LogStash } from "./namespace.js";

type Hash = Record<string, unknown>;

export const UNAME: string = process.platform;

export const PR_SET_NAME = 15;

export function setThreadName(name: string): void {
  Thread.current().set("name", name);
}

export function hashMerge(dst: Hash, src: Hash): Hash {
  for (const [name, svalue] of Object.entries(src)) {
    if (Object.hasOwn(dst, name)) {
      let dvalue = dst[name];
      if (isPlainHash(dvalue) && isPlainHash(svalue)) {
        dvalue = hashMerge(dvalue, svalue);
      } else if (Array.isArray(svalue)) {
        if (Array.isArray(dvalue)) {
          dvalue = union(dvalue, svalue);
        } else {
          dvalue = union([dvalue], svalue);
        }
      } else {
        if (Array.isArray(dvalue)) {
          if (!dvalue.some((item) => rbEqual(item, svalue))) dvalue.push(svalue);
        } else {
          if (!rbEqual(dvalue, svalue)) dvalue = [dvalue, svalue];
        }
      }

      dst[name] = dvalue;
    } else {
      hashAset(dst, name, svalue);
    }
  }

  return dst;
}

export function hashMergeWithDups(dst: Hash, src: Hash): Hash {
  for (const [name, svalue] of Object.entries(src)) {
    if (Object.hasOwn(dst, name)) {
      let dvalue = dst[name];
      if (isPlainHash(dvalue) && isPlainHash(svalue)) {
        dvalue = hashMerge(dvalue, svalue);
      } else if (Array.isArray(svalue)) {
        if (Array.isArray(dvalue)) {
          dvalue = [...dvalue, ...svalue];
        } else {
          dvalue = [dvalue, ...svalue];
        }
      } else {
        if (Array.isArray(dvalue)) {
          if (!dvalue.some((item) => rbEqual(item, svalue))) dvalue.push(svalue);
        } else {
          if (!rbEqual(dvalue, svalue)) dvalue = [dvalue, svalue];
        }
      }

      dst[name] = dvalue;
    } else {
      hashAset(dst, name, svalue);
    }
  }

  return dst;
}

export function hashMergeMany(...hashes: Hash[]): Hash {
  const dst: Hash = {};
  for (const hash of hashes) {
    hashMergeWithDups(dst, hash);
  }
  return dst;
}

export const Util = Object.assign(LogStash.Util, {
  UNAME,
  PR_SET_NAME,
  setThreadName,
  hashMerge,
  hashMergeWithDups,
  hashMergeMany,
});

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Util, null, "LogStash::Util"]]);
