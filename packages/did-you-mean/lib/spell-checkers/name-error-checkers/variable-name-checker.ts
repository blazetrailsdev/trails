import { Hash, hashAref } from "@blazetrails/ruby-compat/hash";
import { rbObjMethods } from "@blazetrails/ruby-compat/method";
import type { NameError } from "@blazetrails/ruby-compat/name-error";
import { rbObjInstanceVariables, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { SpellChecker } from "../../spell-checker.js";

const NAMES_TO_EXCLUDE = new Hash<string, string[]>();
NAMES_TO_EXCLUDE.set("foo", ["fork", "for"]);
NAMES_TO_EXCLUDE.setDefault([]);

export class VariableNameChecker {
  static NAMES_TO_EXCLUDE = NAMES_TO_EXCLUDE;

  static RB_RESERVED_WORDS = [
    "BEGIN",
    "END",
    "alias",
    "and",
    "begin",
    "break",
    "case",
    "class",
    "def",
    "defined?",
    "else",
    "elsif",
    "end",
    "ensure",
    "false",
    "for",
    "module",
    "next",
    "nil",
    "not",
    "redo",
    "rescue",
    "retry",
    "return",
    "self",
    "super",
    "then",
    "true",
    "undef",
    "unless",
    "until",
    "when",
    "while",
    "yield",
    "__LINE__",
    "__FILE__",
    "__ENCODING__",
  ];

  readonly name: string;
  readonly methodNames: string[];
  readonly lvarNames: string[];
  readonly ivarNames: string[];
  readonly cvarNames: string[];
  /** @internal */
  _corrections?: string[];

  constructor(exception: NameError & { localVariables?(): string[] }) {
    this.name = String(exception.constantName).replaceAll("@", "");
    this.lvarNames = rbObjRespondTo(exception, "localVariables") ? exception.localVariables!() : [];
    const receiver = exception.receiver();

    this.methodNames = rbObjMethods(receiver);
    this.ivarNames = rbObjInstanceVariables(Object(receiver));
    this.cvarNames = [];
  }

  get corrections(): string[] {
    const excluded = hashAref(NAMES_TO_EXCLUDE, this.name) as string[];
    return (this._corrections ??= [
      ...new Set(
        new SpellChecker({
          dictionary: [
            ...VariableNameChecker.RB_RESERVED_WORDS,
            ...this.lvarNames,
            ...this.methodNames,
            ...this.ivarNames,
            ...this.cvarNames,
          ],
        }).correct(this.name),
      ),
    ].filter((name) => !excluded.includes(name)));
  }
}
