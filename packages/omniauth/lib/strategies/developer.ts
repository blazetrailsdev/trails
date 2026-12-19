import { Hash } from "@blazetrails/ruby-compat/hash";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { include } from "@blazetrails/ruby-compat/include";
import { isPlainHash, rbInspect, rbModToS, rtest } from "@blazetrails/ruby-compat/object";
import { capitalize } from "@blazetrails/ruby-compat/string/case-mapping";
import { Form } from "../form.js";
import { Strategies } from "../omniauth.js";
import { Strategy, type Options, type StrategyHost } from "../strategy.js";
import type { ClassMethods, ClassMethodsHost } from "../strategy/class-methods.js";

type DeveloperClass = ClassMethodsHost & typeof ClassMethods;

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Developer extends StrategyHost {}

export class Developer {
  declare static option: (name: string, value?: unknown) => unknown;
  declare static uid: DeveloperClass["uid"];
  declare static info: DeveloperClass["info"];

  /** @inlinedFrom OmniAuth::Strategy#initialize omniauth/v2.4.2/lib/omniauth/strategy.rb:50-68 */
  constructor(app: unknown, ...args: unknown[]) {
    const block =
      typeof args.at(-1) === "function" ? (args.pop() as (o: Options) => unknown) : null;
    const klass = this.constructor as unknown as DeveloperClass;
    this.app = app;
    this.env = null!;
    this.options = klass.defaultOptions().dup();

    if (isPlainHash(args.at(-1)) || args.at(-1) instanceof Hash)
      this.options.deepMergeBang(args.pop());
    if (!rtest(this.options.get("name"))) {
      this.options.set(
        "name",
        rbModToS(klass as never)
          .split("::")
          .at(-1)!
          .toLowerCase(),
      );
    }

    for (const arg of klass.args()!) {
      if (args.length === 0) break;

      this.options.set(arg, args.shift());
    }

    if (args.length !== 0)
      throw new ArgumentError(`Received wrong number of arguments. ${rbInspect(args)}`);

    if (block != null) block(this.options);
  }

  async requestPhase(): Promise<unknown> {
    const form = new Form({ title: "User Info", url: this.callbackPath(), method: "get" });
    for (const field of this.options.get("fields") as string[]) {
      const name = String(field);
      form.textField(capitalize(name, []).replaceAll("_", " "), name);
    }
    form.button("Sign In");
    return form.toResponse();
  }
}

include(Developer, Strategy);

Developer.option("fields", ["name", "email"]);
Developer.option("uidField", "email");

Developer.uid(function (this: object) {
  const self = this as Developer;
  return self.request().params[String(self.options.get("uidField"))];
});

Developer.info(function (this: object) {
  const self = this as Developer;
  return Object.fromEntries(
    (self.options.get("fields") as string[]).map((field) => [
      field,
      self.request().params[String(field)],
    ]),
  );
});

Strategies.Developer = Developer;
