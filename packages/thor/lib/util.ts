import { File } from "@blazetrails/ruby-compat/file";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbModName, rbObjAsString, rbObjRespondTo, rtest } from "@blazetrails/ruby-compat/object";
import { RbConfig } from "@blazetrails/ruby-compat/rb-config";
import { capitalize } from "@blazetrails/ruby-compat/string/case-mapping";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { strSqueeze } from "@blazetrails/ruby-compat/string/tr";
import { rbModConstants } from "@blazetrails/ruby-compat/variable";
import { Base, type BaseClass } from "./base.js";
import * as Util from "./util.js";

type ThorClass = BaseClass & { isCommandExists(commandName: string): boolean };

let _rubyCommand: string | undefined;

export function findByNamespace(namespace: string): ThorClass | null {
  if (namespace.length === 0 || /^:/m.test(namespace)) namespace = `default${namespace}`;
  return (
    (Base.subclasses() as ThorClass[]).find((klass) => klass.namespace() === namespace) ?? null
  );
}

export function namespaceFromThorClass(constant: unknown): string {
  constant = rbObjAsString(constant).replace(/^Thor::Sandbox::/gm, "");
  constant = strSqueeze(snakeCase(constant as string), [":"]);
  return constant as string;
}

export function thorClassesIn(klass: BaseClass): BaseClass[] {
  const stringfiedConstants = rbModConstants(klass).map((constant) => rbObjAsString(constant));
  return Base.subclasses().filter((subclass) => {
    if (!rtest(rbModName(subclass))) return false;
    return stringfiedConstants.includes(
      rbModName(subclass)!.replaceAll(`${rbModName(klass)}::`, ""),
    );
  });
}

export function snakeCase(str: string): string {
  if (/^[A-Z_]+$/m.test(str)) return str.toLowerCase();
  const lastMatch = strSqueeze(str.replace(/\B[A-Z]/g, "_$&"), ["_"]).match(/_*(.*)/)!;
  return lastMatch.at(-1)!.toLowerCase();
}

/** @missingRailsArgs join — PERMANENT */
export function camelCase(str: string): string {
  if (!/_/.test(str) && /[A-Z]+.*/.test(str)) return str;
  return stringSplit(str, "_")
    .map((s) => capitalize(s, []))
    .join("");
}

export function findClassAndCommandByNamespace(
  namespace: string,
  fallback: unknown = true,
): [ThorClass | null, string | null] {
  let klass: ThorClass | null = null;
  let command: string | null = null;
  if (namespace.includes(":")) {
    const pieces = stringSplit(namespace, ":");
    command = pieces.pop() ?? null;
    namespace = pieces.join(":");
    if (namespace.length === 0) namespace = "default";
    klass =
      (Base.subclasses() as ThorClass[]).find(
        (thor) => thor.namespace() === namespace && thor.isCommandExists(command!),
      ) ?? null;
  }
  if (!rtest(klass)) {
    klass = Util.findByNamespace(namespace);
    command = null;
  }
  if (!rtest(klass) && rtest(fallback)) {
    command = namespace;
    klass = Util.findByNamespace("");
  }
  return [klass, command];
}
export const findClassAndTaskByNamespace = findClassAndCommandByNamespace;

export function rubyCommand(): string {
  return (_rubyCommand ||= (() => {
    const rubyName = RbConfig.CONFIG["ruby_install_name"];
    let ruby = File.join(RbConfig.CONFIG["bindir"], rubyName);
    ruby += RbConfig.CONFIG["EXEEXT"];

    if (rubyName !== "ruby" && rbObjRespondTo(File, "readlink")) {
      try {
        let alternateRuby = File.join(RbConfig.CONFIG["bindir"], "ruby");
        alternateRuby += RbConfig.CONFIG["EXEEXT"];

        if (File.isSymlink(alternateRuby)) {
          const linkedRuby = File.readlink(alternateRuby);

          if (linkedRuby === rubyName || linkedRuby === ruby) ruby = alternateRuby;
        }
      } catch (e) {
        if (!(e instanceof NotImplementedError)) throw e;
      }
    }

    ruby = ruby.replace(/[^]*\s[^]*/, '"$&"');
    return ruby;
  })());
}

export function escapeGlobs(path: unknown): string {
  return rbObjAsString(path).replace(/[*?{}[\]]/g, "\\$&");
}
