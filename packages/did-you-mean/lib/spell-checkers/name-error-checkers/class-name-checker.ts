import type { NameError } from "@blazetrails/ruby-compat/name-error";
import { toS } from "@blazetrails/ruby-compat/object";
import { constGet, rbModConstants } from "@blazetrails/ruby-compat/variable";
import { SpellChecker } from "../../spell-checker.js";

export class ClassNameChecker {
  static ClassName = class ClassName extends String {
    readonly namespace: string;

    constructor(name: string, namespace = "") {
      super(name);
      this.namespace = namespace;
    }

    fullName(): ClassName {
      return new (this.constructor as typeof ClassName)(`${this.namespace}${this}`);
    }
  };

  readonly className: string;
  /** @internal */
  _receiver: unknown;
  /** @internal */
  _originalMessage: string;
  /** @internal */
  _corrections?: string[];
  /** @internal */
  _scopes?: object[];

  constructor(exception: NameError & { originalMessage(): string }) {
    [this.className, this._receiver, this._originalMessage] = [
      exception.constantName!,
      exception.receiver(),
      exception.originalMessage(),
    ];
  }

  get corrections(): string[] {
    return (this._corrections ??= new SpellChecker({
      dictionary: this.classNames() as unknown as string[],
    })
      .correct(this.className)
      .map((name) =>
        String((name as unknown as InstanceType<typeof ClassNameChecker.ClassName>).fullName()),
      )
      .filter((qualifiedName) => !this._originalMessage.includes(qualifiedName)));
  }

  classNames(): InstanceType<typeof ClassNameChecker.ClassName>[] {
    return this.scopes().flatMap((scope) =>
      rbModConstants(scope).map(
        (c) => new ClassNameChecker.ClassName(c, scope === Object ? "" : `${toS(scope)}::`),
      ),
    );
  }

  scopes(): object[] {
    return (this._scopes ??= [
      ...new Set(
        toS(this._receiver)
          .split("::")
          .reduce(
            (_scopes, scope) => {
              _scopes.push(constGet(_scopes.at(-1)!, scope) as object);
              return _scopes;
            },
            [Object] as object[],
          ),
      ),
    ]);
  }
}
