/**
 * The private and protected methods of the Ruby stdlib files a TS-only package
 * mirrors (`packages/ruby-compat/lib/uri/generic.ts` against
 * `vendor/ruby/<version>/lib/uri/generic.rb`), for the internal count in
 * `extra-surface.ts`. Such a package has no row in `rails-api.json`, so the
 * names are read from the vendored source.
 */
import * as fs from "fs";
import * as path from "path";
import type { ClassInfo, MethodInfo } from "@blazetrails/parity/types";
import parityConfig from "../../../../parity.config.js";
import { packageRubyRoot } from "../config.js";
import { rubyFileToTs } from "../conventions.js";
import { ROOT_DIR, TS_ONLY_PACKAGES } from "./config.js";

/** Each class or module of a stdlib source, with the private and protected methods it declares. */
export function stdlibPrivates(source: string, file: string): { fqn: string; info: ClassInfo }[] {
  const entities: { fqn: string; info: ClassInfo }[] = [];
  const open: { indent: number; private: boolean; isStatic: boolean; info: ClassInfo }[] = [];
  for (const line of source.replace(/^=begin[\s\S]*?^=end/gm, "").split("\n")) {
    const [, space, code] = /^(\s*)(.*?)\s*(?:#.*)?$/.exec(line)!;
    const indent = space.length;
    const scope = open.at(-1);
    const declared = /^(class|module)\s+(?:([\w:]+)|<<\s*self)/.exec(code);
    if (declared !== null && !/\bend$/.test(code)) {
      const isStatic = declared[2] === undefined;
      const info =
        isStatic && scope !== undefined
          ? scope.info
          : ({
              name: declared[2] ?? "",
              file,
              instanceMethods: [],
              classMethods: [],
            } as unknown as ClassInfo);
      open.push({ indent, private: false, isStatic, info });
      if (!isStatic) entities.push({ fqn: info.name, info });
      continue;
    }
    if (scope === undefined) continue;
    if (code === "end" && indent === scope.indent) {
      open.pop();
      continue;
    }
    const add = (name: string, isStatic = scope.isStatic): void => {
      const methods = isStatic ? scope.info.classMethods : scope.info.instanceMethods;
      methods.push({ name, visibility: "private", file, params: [] } as unknown as MethodInfo);
    };
    const visibility = /^(public|protected|private|private_class_method)\b\s*(.*)$/.exec(code);
    if (visibility !== null && visibility[2] === "") scope.private = visibility[1] !== "public";
    else if (visibility !== null && visibility[1] !== "public") {
      const isStatic = visibility[1] === "private_class_method" || scope.isStatic;
      const def = /^def\s+(?:self\.)?([\w]+[?!=]?)/.exec(visibility[2]);
      if (def !== null) add(def[1], isStatic);
      else for (const [, name] of visibility[2].matchAll(/:(\w+[?!=]?)/g)) add(name, isStatic);
    } else if (scope.private) {
      const def = /^def\s+(\w+[?!=]?)(?!\.)/.exec(code);
      if (def !== null) add(def[1]);
    }
  }
  return entities;
}

/** TS file → the stdlib `.rb` of `pkg`'s Ruby root it mirrors, for a TS-only package. */
export function stdlibFilesByTsFile(pkg: string): Map<string, { file: string; abs: string }> {
  const out = new Map<string, { file: string; abs: string }>();
  const row = parityConfig.packages.find((candidate) => candidate.name === pkg);
  if (row === undefined || !TS_ONLY_PACKAGES.includes(pkg)) return out;
  const root = packageRubyRoot(parityConfig, ROOT_DIR, row);
  if (root === null || !fs.existsSync(root)) return out;
  for (const file of fs.globSync("**/*.rb", { cwd: root })) {
    const posix = file.split(path.sep).join("/");
    out.set(rubyFileToTs(posix, pkg), { file: posix, abs: path.join(root, file) });
  }
  return out;
}
