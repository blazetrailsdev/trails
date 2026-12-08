import { Autoload, classify, extractOptionsBang, type Extended } from "@blazetrails/activesupport";
import { classModule, constDefined, extend, include } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { Devise } from "./namespaces.js";

type ModuleObject = Record<string, unknown>;
type AnyClass = abstract new (...args: never[]) => unknown;

interface DeviseModel {
  deviseModules: string[];
  deviseModulesHookBang(block: () => void): void;
}

export class MissingAttribute extends StandardError {
  /** @internal */
  private _attributes: string[];

  constructor(attributes: string[]) {
    super();
    this._attributes = attributes;
  }

  override get message(): string {
    return `The following attribute(s) is (are) missing on your model: ${this._attributes.join(", ")}`;
  }
}

export class Models {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static MissingAttribute = MissingAttribute;

  /** @noRailsEquivalent PERMANENT */
  static loadPath: Autoload.Autoload["loadPath"] = {};

  static config(mod: ModuleObject, ...accessors: string[]): void {
    Object.defineProperty(mod, "availableConfigs", {
      value: accessors,
      writable: true,
      configurable: true,
    });

    for (const accessor of accessors) {
      Object.defineProperty(mod, accessor, {
        get(this: Record<string, unknown>) {
          const superclass = Object.getPrototypeOf(this) as Record<string, unknown>;
          if (Object.hasOwn(this, `_${accessor}`)) {
            return this[`_${accessor}`];
          } else if (rbObjRespondTo(superclass, accessor)) {
            return superclass[accessor];
          } else {
            return (Devise as unknown as Record<string, unknown>)[accessor];
          }
        },
        set(this: Record<string, unknown>, value: unknown) {
          this[`_${accessor}`] = value;
        },
        enumerable: true,
        configurable: true,
      });
    }
  }

  /** @missingRailsArgs new — CONVERGEABLE call-args-walker-folds-fail-new-like-raise-new */
  static checkFieldsBang(klass: (new () => object) & DeviseModel): void {
    const failedAttributes: string[] = [];
    const instance = new klass();

    for (const mod of klass.deviseModules) {
      const constant = constGet(this, classify(mod)) as {
        requiredFields(klass: unknown): string[];
      };

      for (const field of constant.requiredFields(klass)) {
        if (!rbObjRespondTo(instance, field)) failedAttributes.push(field);
      }
    }

    if (failedAttributes.length > 0) {
      throw new MissingAttribute(failedAttributes);
    }
  }

  devise(this: AnyClass & DeviseModel, ...modules: (string | Record<string, unknown>)[]): void {
    const options = { ...extractOptionsBang(modules) } as Record<string, unknown>;

    const order = (s: string) => {
      const index = Devise.ALL.indexOf(s);
      return index === -1 ? -1 : index;
    };
    const selectedModules = [...new Set(modules as string[])].sort((a, b) => order(a) - order(b));

    this.deviseModulesHookBang(() => {
      include(this, Devise.Orm!);

      include(this, Devise.Models!.Authenticatable!);

      for (const m of selectedModules) {
        const mod = constGet(Devise.Models!, classify(m)) as ModuleObject;

        if (constDefined(mod, "ClassMethods")) {
          const classMod = constGet(mod, "ClassMethods") as ModuleObject & {
            availableConfigs: string[];
          };
          extend(this, classMod);

          if (rbObjRespondTo(classMod, "availableConfigs")) {
            const availableConfigs = classMod.availableConfigs;
            for (const config of availableConfigs) {
              if (!Object.hasOwn(options, config)) continue;
              (this as unknown as Record<string, unknown>)[config] = options[config];
              delete options[config];
            }
          }
        }

        include(this, mod);
      }

      this.deviseModules = [...new Set([...this.deviseModules, ...selectedModules])];
      for (const [key, value] of Object.entries(options)) {
        (this as unknown as Record<string, unknown>)[key] = value;
      }
    });
  }

  deviseModulesHookBang(block: () => void): void {
    block();
  }
}

extend(Models, Autoload);
Devise.Models = Models as typeof Models & Extended<typeof Autoload>;
