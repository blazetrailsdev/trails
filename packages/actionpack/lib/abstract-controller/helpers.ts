import {
  callerLocations,
  camelize,
  classAttribute,
  Concern,
  constantize,
  extend,
  isAnonymous,
  kernelArray,
  NameError,
} from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Dir } from "@blazetrails/ruby-compat/dir";
import {
  include,
  defineModule,
  isModuleIncluded,
  rbCModule,
  constDefined,
  constSet,
  rbObjIsKindOf,
} from "@blazetrails/ruby-compat/include";
import {
  isPlainHash,
  rbClassSuperclass,
  rbDeclareIvar,
  rbFSend,
  rbModName,
  rbModSingletonP,
  rbObjIvarDefined,
  rbObjIvarGet,
  rbObjIvarSet,
  rbObjClass,
} from "@blazetrails/ruby-compat/object";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { constGet } from "@blazetrails/ruby-compat/variable";

export type HelperMethodsModule = object;

export interface HelpersClassMethods {
  _helpers?: HelperMethodsModule;
  _helperMethods?: string[];
  name?: string;
}

export interface HelpersClass extends HelpersClassMethods {
  _helpers: HelperMethodsModule;
  _helperMethods: string[];
  name: string;
  helperMethod: typeof helperMethod;
  helper: typeof helper;
  clearHelpers: typeof clearHelpers;
  _helpersForModification: typeof _helpersForModification;
  defineHelpersModule: typeof defineHelpersModule;
  defaultHelperModuleBang: typeof defaultHelperModuleBang;
  modulesForHelpers: (typeof Resolution)["modulesForHelpers"];
}

type HelperArgument = HelperMethodsModule | string | HelperArgument[];

export type HelperMethodNameList = string | HelperMethodNameList[];

export function modulesForHelpers(
  modulesOrHelperPrefixes: HelperArgument[],
): HelperMethodsModule[] {
  return (modulesOrHelperPrefixes as unknown[]).flat(Infinity).map((moduleOrHelperPrefix) => {
    if (rbObjIsKindOf(moduleOrHelperPrefix, rbCModule) || isPlainHash(moduleOrHelperPrefix)) {
      return moduleOrHelperPrefix as HelperMethodsModule;
    } else if (typeof moduleOrHelperPrefix === "string") {
      let helperPrefix = isSymbol(moduleOrHelperPrefix)
        ? symbolToS(moduleOrHelperPrefix)
        : moduleOrHelperPrefix;
      if (!/^[A-Z]/.test(helperPrefix)) helperPrefix = camelize(helperPrefix);
      return constantize(`${helperPrefix}Helper`) as HelperMethodsModule;
    } else {
      throw new ArgumentError("helper must be a String, Symbol, or Module");
    }
  });
}

/** @inventedArm replaceAll — PERMANENT */
export function allHelpersFromPath(path: string | string[]): string[] {
  const helpers = kernelArray(path).flatMap((_path) => {
    const names = Dir.glob(`${_path}/**/*{-,_}helper.{ts,js,rb}`).map((file) =>
      file.slice(String(_path).length + 1, -"_helper.rb".length).replaceAll("-", "_"),
    );
    return names.sort();
  });
  return [...new Set(helpers)];
}

export function helperModulesFromPaths(
  this: {
    modulesForHelpers(modulesOrHelperPrefixes: HelperArgument[]): HelperMethodsModule[];
    allHelpersFromPath(path: string | string[]): string[];
  },
  paths: string | string[],
): HelperMethodsModule[] {
  return this.modulesForHelpers(this.allHelpersFromPath(paths));
}

export const Resolution = { modulesForHelpers, allHelpersFromPath, helperModulesFromPaths };

/**
 * `_helpers` is a plain-object module, so a method defined here reaches only a
 * class that includes the module afterwards. A view context class built before
 * this call keeps the methods it copied, where Rails' includers share the
 * module's method table (`rb_include_module`, vendor/ruby/v3.3.11/class.c:1179);
 * docs/porting/modules.md, "A method defined on a module after it is included".
 *
 * @inventedArm if — PERMANENT
 * @inventedArm getScriptNameOrSourceURL — PERMANENT
 * @inventedArm getLineNumber — PERMANENT
 */
export function helperMethod(this: HelpersClass, ...methods: HelperMethodNameList[]): void {
  const flat = (methods as readonly unknown[]).flat(Infinity) as string[];
  this._helperMethods = [...this._helperMethods, ...flat];

  const location = callerLocations(1, 1)[0];
  const [file, line] = [
    location?.callSite?.getScriptNameOrSourceURL(),
    location?.callSite?.getLineNumber() ?? 1,
  ];
  type Body = (this: { controller: object }, ...args: unknown[]) => unknown;
  let callSite = (body: Body): Body => body;
  try {
    callSite = (0, eval)(
      `${"\n".repeat(line - 1)}(function (body) { return function (...args) { return body.apply(this, args); }; })` +
        (file ? `\n//# sourceURL=${file.replace(/[\r\n\u2028\u2029]/g, "")}` : ""),
    ) as typeof callSite;
  } catch (e) {
    if (!(e instanceof EvalError)) throw e;
  }

  for (const method of flat) {
    const attr = /^[A-Za-z_]\w*=$/.test(method) ? method.slice(0, -1) : method;
    const writer = this._helperMethods.includes(`${attr}=`);
    const mod = this._helpersForModification();
    Object.defineProperty(mod, attr, {
      get: callSite(function () {
        const controller = this.controller as Record<string, unknown>;
        if (attr in controller) {
          const value = controller[attr];
          if (typeof value !== "function") return value;
        }
        return callSite((...args) => rbFSend(controller, attr, ...args));
      }),
      set: writer
        ? callSite(function (value) {
            rbFSend(this.controller, `${attr}=`, value);
          })
        : undefined,
      enumerable: true,
      configurable: true,
    });
    if (method !== attr) {
      Object.defineProperty(mod, method, {
        value(this: { controller: object }, ...args: unknown[]): unknown {
          return rbFSend(this.controller, method, ...args);
        },
        writable: true,
        enumerable: true,
        configurable: true,
      });
    }
  }
}

export function helper(
  this: HelpersClass,
  ...args: Array<HelperArgument | ((mod: Record<string, unknown>) => void)>
): void {
  const last = args.at(-1);
  const block =
    typeof last === "function" && !rbObjIsKindOf(last, rbCModule)
      ? (args.pop() as (mod: Record<string, unknown>) => void)
      : null;
  for (const mod of this.modulesForHelpers(args)) {
    if (isModuleIncluded(this._helpers, mod)) continue;
    include(this._helpersForModification(), mod);
  }

  if (block) {
    const mod = this._helpersForModification();
    block.call(mod, mod as Record<string, unknown>);
  }
}

export function clearHelpers(this: HelpersClass): void {
  const inheritedHelperMethods = this._helperMethods;
  this._helpers = {};
  this._helperMethods = [];

  inheritedHelperMethods.forEach((meth) => this.helperMethod(meth));
  if (!isAnonymous(this)) this.defaultHelperModuleBang();
}

/**
 * @inventedArm if — PERMANENT
 * @internal
 */
export function _helpersForModification(this: HelpersClass): HelperMethodsModule {
  if (!rbObjIvarDefined(this, "@_helpers") && !rbModSingletonP(this)) {
    inherited.call(rbClassSuperclass(this)!, this);
  }
  if (rbObjIvarGet(this, "@_helpers") == null) {
    this._helpers = this.defineHelpersModule(this, rbClassSuperclass(this)!._helpers);
  }
  return this._helpers;
}

/** @internal */
export function defineHelpersModule(
  this: HelpersClass,
  klass: HelpersClass,
  helpers: HelperMethodsModule | null = null,
): HelperMethodsModule {
  if (constDefined(klass, "HelperMethods", false)) {
    return constGet(klass, "HelperMethods") as HelperMethodsModule;
  }

  const mod: HelperMethodsModule = {};
  constSet(klass, "HelperMethods", mod);
  if (helpers != null) include(mod, helpers);
  return mod;
}

/** @internal */
export function defaultHelperModuleBang(this: HelpersClass): void {
  const helperPrefix = rbModName(this)!.replace(/Controller$/, "");
  try {
    this.helper(helperPrefix);
  } catch (e) {
    if (!(e instanceof NameError)) throw e;
    if (!e.isMissingName(`${helperPrefix}Helper`)) throw e;
  }
}

function inherited(this: HelpersClass, klass: HelpersClass): void {
  (klass as { _helpers: HelperMethodsModule | null })._helpers = null;

  if (!isAnonymous(klass)) klass.defaultHelperModuleBang();
}

export const ClassMethods = {
  helperMethod,
  helper,
  clearHelpers,
  _helpersForModification,
  defineHelpersModule,
  defaultHelperModuleBang,
  set _helpers(value: HelperMethodsModule | null) {
    rbObjIvarSet(this, "@_helpers", value);
  },
};
include(ClassMethods, Resolution);

/** @inventedArm if — PERMANENT */
export const Helpers = defineModule({
  get _helpers(): HelperMethodsModule {
    return (rbObjClass(this) as ReturnType<typeof rbObjClass> & Pick<HelpersClass, "_helpers">)
      ._helpers;
  },
  ClassMethods,
}) as {
  readonly _helpers: HelperMethodsModule;
  ClassMethods: typeof ClassMethods;
} & typeof Resolution;
extend(Helpers, Concern);

Concern.included.call(Helpers, null, function (this: HelpersClass) {
  classAttribute.call(this, "_helperMethods", { default: [] });

  rbDeclareIvar({ prototype: this }, "@_helpers", "__helpers");
  Object.defineProperty(this, "_helpers", {
    configurable: true,
    get(this: HelpersClass) {
      if (!rbObjIvarDefined(this, "@_helpers") && !rbModSingletonP(this)) {
        inherited.call(rbClassSuperclass(this)!, this);
      }
      if (rbObjIvarGet(this, "@_helpers") != null) {
        return rbObjIvarGet(this, "@_helpers");
      } else {
        return rbClassSuperclass(this)!._helpers;
      }
    },
  });

  this._helpers = this.defineHelpersModule(this);
});

extend(Helpers, Resolution);
