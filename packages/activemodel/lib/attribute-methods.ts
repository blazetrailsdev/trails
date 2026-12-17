import { unpack1 } from "@blazetrails/ruby-compat/array";
import { excSetBacktrace, rbFCaller } from "@blazetrails/ruby-compat/backtrace-location";
import { Concurrent } from "@blazetrails/ruby-compat/concurrent/map";
import { filterMap } from "@blazetrails/ruby-compat/enumerable";
import { block, fetch, Hash, isInclude } from "@blazetrails/ruby-compat/hash";
import {
  rbClearMethodCache,
  constDefined,
  constSet,
  isWriteThroughCopy,
  reopenable,
} from "@blazetrails/ruby-compat/include";
import {
  basicObjRespondTo,
  rbClassInstanceMethods,
  rbFSend,
  rbModMethodDefined,
  rbModUndefMethod,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";
import { regexpEscape } from "@blazetrails/ruby-compat/regexp";
import { b } from "@blazetrails/ruby-compat/string/b";
import {
  camelize,
  classAttribute,
  CodeGenerator,
  Concern,
  extend,
  include,
  type Extended,
  type Included,
  upcaseFirst,
} from "@blazetrails/activesupport";
import { NoMethodError } from "./attribute-assignment.js";
import { AttributeRegistration } from "./attribute-registration.js";

export interface AttributeMethods {
  methodMissing(method: string, ...args: unknown[]): unknown;
  attributeMissing(match: AttributeMethod, ...args: unknown[]): unknown;
  isRespondTo(method: string): boolean;
}

const __FILE__ = import.meta.url;
const __LINE__ = 0;

export class MissingAttributeError extends globalThis.Error {
  constructor(message?: string) {
    super(message);
    this.name = "MissingAttributeError";
  }
}

export class AttrNames {
  static readonly DEF_SAFE_NAME = /^[a-zA-Z_]\w*$/;

  static defineAttributeAccessorMethod<T>(
    owner: unknown,
    attrName: string,
    { writer = false }: { writer?: boolean },
    block: (tempMethodName: string, attrNameExpr: string) => T,
  ): T {
    const methodName = `${attrName}${writer ? "=" : ""}`;
    // eslint-disable-next-line no-control-regex -- Ruby's `ascii_only?` (attribute_methods.rb:579)
    if (/^[\x00-\x7f]*$/.test(attrName) && AttrNames.DEF_SAFE_NAME.test(attrName)) {
      return block(methodName, `'${attrName}'`);
    } else {
      const safeName = unpack1(b(attrName), "h*");
      const constName = `ATTR_${safeName}`;
      if (!constDefined(this, constName)) constSet(this, constName, attrName);
      const tempMethodName = `__temp__${safeName}${writer ? "=" : ""}`;
      const attrNameExpr = `::ActiveModel::AttributeMethods::AttrNames::${constName}`;
      return block(tempMethodName, attrNameExpr);
    }
  }
}

export class AttributeMethodPattern {
  readonly prefix: string;
  readonly suffix: string;
  readonly proxyTarget: string;
  readonly parameters: string | false;
  private readonly regex: RegExp;

  constructor({
    prefix = "",
    suffix = "",
    parameters = null,
  }: { prefix?: string; suffix?: string; parameters?: string | null | false } = {}) {
    const bang = suffix.endsWith("!");
    this.prefix = prefix;
    this.suffix = bang ? suffix.slice(0, -1) : suffix;
    this.parameters = parameters == null ? "..." : bang && parameters === false ? "" : parameters;
    this.regex = this.suffix.endsWith("?")
      ? new RegExp(
          `^has(?:${regexpEscape(upcaseFirst(this.prefix))})(.*)(?:${regexpEscape(this.suffix.slice(0, -1))})$`,
        )
      : new RegExp(`^(?:${regexpEscape(this.prefix)})(.*)(?:${regexpEscape(this.suffix)})$`);
    const target = `${prefix}${this.camelJoined ? "Attribute" : "attribute"}`;
    this.proxyTarget = this.suffix.endsWith("?")
      ? `is${camelize(`${target}${this.suffix.slice(0, -1)}`)}`
      : `${target}${this.suffix}${bang ? "Bang" : ""}`;
  }

  match(methodName: string): AttributeMethod | null {
    const md = this.regex.exec(methodName);
    if (md) {
      return new AttributeMethod(this.proxyTarget, this.attrName(md[1]));
    }
    return null;
  }

  methodName(attrName: string): string {
    const name = this.camelJoined ? upcaseFirst(attrName) : attrName;
    if (this.suffix.endsWith("?")) {
      return `has${upcaseFirst(`${this.prefix}${name}`)}${this.suffix.slice(0, -1)}`;
    }
    return `${this.prefix}${name}${this.suffix}`;
  }

  private attrName(name: string): string {
    if (!this.camelJoined && !(this.suffix.endsWith("?") && this.prefix === "")) return name;
    return /^[A-Z][A-Z]/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1);
  }

  private get camelJoined(): boolean {
    return this.prefix !== "" && !this.prefix.endsWith("_");
  }
}

export class AttributeMethod {
  constructor(
    readonly proxyTarget: string,
    readonly attrName: string,
  ) {}
}

export interface ReadWriteHost {
  /** @internal */
  _readAttribute(attr: string): unknown;
  /** @internal */
  _writeAttribute(name: string, value: unknown): void;
  [key: string]: unknown;
}

export interface AttributeMethodHost {
  attributeNames(): string[];
  attributeMethodPatterns: AttributeMethodPattern[];
  attributeAliases: Record<string, string>;
  /** @internal */
  _aliasesByAttributeName: Hash<string, string[]>;
  /** @internal */
  _generatedAttributeMethods?: Record<string, unknown>;
}

export interface ClassMethodsHost extends AttributeMethodHost, Extended<typeof ClassMethods> {}

export interface InstanceHost {
  /** @internal */
  _attributes?: { isKey(name: string): boolean };
  attributes: Record<string, unknown>;
  attributeMethodPatterns?: AttributeMethodPattern[];
  constructor: AttributeMethodHost;
}

export interface InstanceMethodsHost extends InstanceHost, Included<typeof AttributeMethods> {
  constructor: ClassMethodsHost;
}

const NAME_COMPILABLE_REGEXP = /^[a-zA-Z_]\w*[!?=]?$/;
const CALL_COMPILABLE_REGEXP = /^[a-zA-Z_]\w*[!?]?$/;

export const ClassMethods = {
  attributeMethodPrefix(
    this: ClassMethodsHost,
    ...prefixes: string[] | [...prefixes: string[], kwargs: { parameters?: string | null | false }]
  ): void {
    const last = prefixes[prefixes.length - 1];
    const { parameters = null } =
      typeof last === "object" && last !== null
        ? (prefixes.pop() as { parameters?: string | null | false })
        : {};
    this.attributeMethodPatterns = [
      ...this.attributeMethodPatterns,
      ...(prefixes as string[]).map((prefix) => new AttributeMethodPattern({ prefix, parameters })),
    ];
    this.undefineAttributeMethods();
  },

  attributeMethodSuffix(
    this: ClassMethodsHost,
    ...suffixes: string[] | [...suffixes: string[], kwargs: { parameters?: string | null | false }]
  ): void {
    const last = suffixes[suffixes.length - 1];
    const { parameters = null } =
      typeof last === "object" && last !== null
        ? (suffixes.pop() as { parameters?: string | null | false })
        : {};
    this.attributeMethodPatterns = [
      ...this.attributeMethodPatterns,
      ...(suffixes as string[]).map((suffix) => new AttributeMethodPattern({ suffix, parameters })),
    ];
    this.undefineAttributeMethods();
  },

  attributeMethodAffix(
    this: ClassMethodsHost,
    ...affixes: Array<{ prefix: string; suffix: string; parameters?: string | null | false }>
  ): void {
    this.attributeMethodPatterns = [
      ...this.attributeMethodPatterns,
      ...affixes.map((affix) => new AttributeMethodPattern(affix)),
    ];
    this.undefineAttributeMethods();
  },

  aliasAttribute(this: ClassMethodsHost, newName: string, oldName: string): void {
    this.attributeAliases = { ...this.attributeAliases, [newName]: oldName };
    this.aliasesByAttributeName().set(oldName, [
      ...new Set([...this.aliasesByAttributeName().get(oldName)!, newName]),
    ]);
    this.eagerlyGenerateAliasAttributeMethods(newName, oldName);
  },

  eagerlyGenerateAliasAttributeMethods(
    this: ClassMethodsHost,
    newName: string,
    oldName: string,
  ): void {
    CodeGenerator.batch(this.generatedAttributeMethods(), __FILE__, __LINE__, (codeGenerator) => {
      this.generateAliasAttributeMethods(codeGenerator, newName, oldName);
    });
  },

  generateAliasAttributeMethods(
    this: ClassMethodsHost,
    codeGenerator: CodeGenerator,
    newName: string,
    oldName: string,
  ): void {
    CodeGenerator.batch(codeGenerator, __FILE__, __LINE__, () => {
      for (const pattern of this.attributeMethodPatterns) {
        this.aliasAttributeMethodDefinition(codeGenerator, pattern, newName, oldName);
      }
      this.attributeMethodPatternsCache().clear();
    });
  },

  aliasAttributeMethodDefinition(
    this: ClassMethodsHost,
    codeGenerator: CodeGenerator,
    pattern: AttributeMethodPattern,
    newName: string,
    oldName: string,
  ): void {
    const methodName = pattern.methodName(newName);
    const targetName = pattern.methodName(oldName);
    const parameters = pattern.parameters;

    const mangledName = this.buildMangledName(targetName);

    const callArgs: string[] = [];
    if (parameters) callArgs.push(parameters);

    this.defineCall(codeGenerator, methodName, targetName, mangledName, parameters, callArgs, {
      namespace: "alias_attribute",
      as: methodName,
    });
  },

  isAttributeAlias(this: ClassMethodsHost, newName: string): boolean {
    return Object.hasOwn(this.attributeAliases, newName);
  },

  attributeAlias(this: ClassMethodsHost, name: string): string | undefined {
    return this.attributeAliases[name];
  },

  defineAttributeMethods(this: ClassMethodsHost, ...attrNames: string[]): void {
    CodeGenerator.batch(this.generatedAttributeMethods(), __FILE__, __LINE__, (owner) => {
      for (const attrName of attrNames) {
        this.defineAttributeMethod(attrName, { _owner: owner });
        for (const aliasedName of this.aliasesByAttributeName().get(attrName)!) {
          this.generateAliasAttributeMethods(owner, aliasedName, attrName);
        }
      }
    });
  },

  defineAttributeMethod(
    this: ClassMethodsHost,
    attrName: string,
    options: { _owner?: Record<string, unknown> | CodeGenerator; as?: string } = {},
  ): void {
    const { _owner = this.generatedAttributeMethods(), as = attrName } = options;
    CodeGenerator.batch(_owner, __FILE__, __LINE__, (owner) => {
      for (const pattern of this.attributeMethodPatterns) {
        this.defineAttributeMethodPattern(pattern, attrName, { owner, as });
      }
      this.attributeMethodPatternsCache().clear();
    });
  },

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm answersWithAMethod — PERMANENT
   */
  defineAttributeMethodPattern(
    this: ClassMethodsHost,
    pattern: AttributeMethodPattern,
    attrName: string,
    { owner, as, override = false }: { owner: CodeGenerator; as: string; override?: boolean },
  ): void {
    const canonicalMethodName = pattern.methodName(attrName);
    const publicMethodName = pattern.methodName(as);

    if (this.isInstanceMethodAlreadyImplemented(publicMethodName)) {
      if (!override) return;
    }

    if (pattern.parameters === false && !override && answersWithAMethod(this, publicMethodName)) {
      return;
    }

    const generateMethod = camelize(`define_method_${pattern.proxyTarget}`, false);

    if (rbObjRespondTo(this, generateMethod)) {
      rbFSend(this, generateMethod, String(attrName), { owner, as });
    } else {
      this.defineProxyCall(
        owner,
        canonicalMethodName,
        pattern.proxyTarget,
        pattern.parameters,
        attrName,
        {
          namespace: "active_model_proxy",
          as: publicMethodName,
        },
      );
    }
  },

  undefineAttributeMethods(this: ClassMethodsHost): void {
    if (Object.hasOwn(this, "_generatedAttributeMethods")) {
      const mod = this._generatedAttributeMethods!;
      rbModUndefMethod(mod, ...rbClassInstanceMethods(mod));
    }
    this.attributeMethodPatternsCache().clear();
  },

  /** @inventedArm if — PERMANENT */
  aliasesByAttributeName(this: ClassMethodsHost): Hash<string, string[]> {
    if (!Object.hasOwn(this, "_aliasesByAttributeName")) {
      this._aliasesByAttributeName = new Hash<string, string[]>((h, k) => {
        const v: string[] = [];
        h.set(k, v);
        return v;
      });
    }
    return this._aliasesByAttributeName;
  },

  /** @internal */
  resolveAttributeName(this: ClassMethodsHost, name: string): string {
    return fetch(
      this.attributeAliases,
      AttributeRegistration.ClassMethods.resolveAttributeName.call(this, name),
      block((key) => key),
    );
  },

  /**
   * @internal
   * @inventedArm if — PERMANENT
   */
  generatedAttributeMethods(this: ClassMethodsHost): Record<string, unknown> {
    if (!Object.hasOwn(this, "_generatedAttributeMethods")) {
      const mod: Record<string, unknown> = Object.defineProperty({}, reopenable, { value: true });
      include(this, mod);
      this._generatedAttributeMethods = mod;
    }
    return this._generatedAttributeMethods!;
  },

  /** @internal */
  isInstanceMethodAlreadyImplemented(this: ClassMethodsHost, methodName: string): boolean {
    return (
      Object.hasOwn(this, "_generatedAttributeMethods") &&
      rbModMethodDefined(this._generatedAttributeMethods!, methodName)
    );
  },

  /**
   * @internal
   * @inventedArm if — PERMANENT
   */
  attributeMethodPatternsCache(
    this: ClassMethodsHost,
  ): InstanceType<typeof Concurrent.Map<string, Array<AttributeMethod>>> {
    const h = this as AttributeMethodHost & {
      _attributeMethodPatternsCache?: InstanceType<
        typeof Concurrent.Map<string, Array<AttributeMethod>>
      >;
    };
    if (!Object.hasOwn(h, "_attributeMethodPatternsCache")) {
      h._attributeMethodPatternsCache = new Concurrent.Map({ initialCapacity: 4 });
    }
    return h._attributeMethodPatternsCache!;
  },

  /** @internal */
  attributeMethodPatternsMatching(
    this: ClassMethodsHost,
    methodName: string,
  ): Array<AttributeMethod> {
    return this.attributeMethodPatternsCache().computeIfAbsent(methodName, () =>
      filterMap(this.attributeMethodPatterns, (pattern) => pattern.match(methodName)),
    );
  },

  /** @internal */
  defineProxyCall(
    this: ClassMethodsHost,
    codeGenerator: CodeGenerator,
    name: string,
    proxyTarget: string,
    parameters: string | null | false,
    ...rest: [...callArgs: string[], options: { namespace: string; as?: string }]
  ): void {
    const options = rest[rest.length - 1] as { namespace: string; as?: string };
    const callArgs = rest.slice(0, -1) as string[];
    const mangledName = this.buildMangledName(name);

    if (parameters) callArgs.push(parameters);

    const namespace = `${options.namespace}_${proxyTarget}`;

    this.defineCall(codeGenerator, name, proxyTarget, mangledName, parameters, callArgs, {
      namespace,
      as: options.as ?? name,
    });
  },

  /** @internal */
  buildMangledName(name: string): string {
    if (NAME_COMPILABLE_REGEXP.test(name)) return name;
    return `__temp__${unpack1(b(name), "h*")}`;
  },

  /**
   * @internal
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm rbObjRespondTo — PERMANENT
   * @inventedArm slice — PERMANENT
   */
  defineCall(
    this: ClassMethodsHost,
    codeGenerator: CodeGenerator,
    name: string,
    targetName: string,
    mangledName: string,
    parameters: string | null | false,
    callArgs: string[],
    { namespace, as }: { namespace: string; as: string },
  ): void {
    const reader =
      this.attributeAliases[name] === targetName && rbObjRespondTo(this, "defineMethodAttribute");
    type Body = (self: ReadWriteHost, args: unknown[]) => unknown;
    let descriptor: (body: Body) => PropertyDescriptor;
    let cachedName = mangledName;
    if (reader) {
      cachedName = `${mangledName}__reader`;
      descriptor = (body) => ({
        get(this: ReadWriteHost) {
          return body(this, []);
        },
        set(this: ReadWriteHost, value: unknown) {
          rbFSend(this, `${targetName}=`, value);
        },
        configurable: true,
      });
    } else if (parameters === false) {
      cachedName = `${mangledName}__getter`;
      descriptor = (body) => ({
        get(this: ReadWriteHost) {
          return body(this, []);
        },
        configurable: true,
      });
    } else {
      descriptor = (body) => ({
        value: function (this: ReadWriteHost, ...args: unknown[]) {
          return body(this, args);
        },
        writable: true,
        configurable: true,
      });
    }

    codeGenerator.defineCachedMethod(cachedName, { namespace, as }, (batch) => {
      let body: Body;
      if (CALL_COMPILABLE_REGEXP.test(targetName)) {
        body = (self, args) => rbFSend(self, targetName, ...sent, ...args);
      } else {
        callArgs.unshift(targetName);
        body = (self, args) => rbFSend(self, ...(sent as [string, ...string[]]), ...args);
      }
      const sent = parameters ? callArgs.slice(0, -1) : callArgs;

      batch.push((mod) => {
        Object.defineProperty(mod, cachedName, descriptor(body));
      });
    });
  },
};

export const AttributeMethods = {
  ClassMethods,

  methodMissing(this: InstanceMethodsHost, method: string, ...args: unknown[]): unknown {
    if (this.isRespondToWithoutAttributes(method, true)) {
      throw new NoMethodError(
        `undefined method '${method}' for an instance of ${(this.constructor as { name?: string }).name ?? "unknown"}`,
      );
    } else {
      const match = this.matchedAttributeMethod(method);
      if (match) return this.attributeMissing(match, ...args);
      throw new NoMethodError(
        `undefined method '${method}' for an instance of ${(this.constructor as { name?: string }).name ?? "unknown"}`,
      );
    }
  },

  attributeMissing(
    this: Record<string, unknown>,
    match: AttributeMethod,
    ...args: unknown[]
  ): unknown {
    return rbFSend(this, match.proxyTarget, match.attrName, ...args);
  },

  isRespondToWithoutAttributes(
    this: object,
    method: string,
    includePrivateMethods: boolean = false,
  ): boolean {
    return basicObjRespondTo(this, method);
  },

  isRespondTo(
    this: InstanceMethodsHost,
    method: string,
    includePrivateMethods: boolean = false,
  ): boolean {
    if (basicObjRespondTo(this, method)) {
      return true;
    } else {
      return this.matchedAttributeMethod(String(method)) !== null;
    }
  },

  /** @internal */
  isAttributeMethod(this: InstanceMethodsHost, attrName: string): boolean {
    return this.isRespondToWithoutAttributes("attributes") && isInclude(this.attributes, attrName);
  },

  /** @internal */
  matchedAttributeMethod(this: InstanceMethodsHost, methodName: string): AttributeMethod | null {
    const matches = this.constructor.attributeMethodPatternsMatching(methodName);
    return matches.find((m) => this.isAttributeMethod(m.attrName)) ?? null;
  },

  /** @internal */
  missingAttribute(this: InstanceHost, attrName: string, stack: string[]): never {
    const err = new MissingAttributeError(
      `missing attribute '${attrName}' for ${(this.constructor as { name?: string }).name ?? "unknown"}`,
    );
    excSetBacktrace(err, stack);
    throw err;
  },

  /** @internal */
  _readAttribute(this: InstanceMethodsHost, attr: string): unknown {
    return rbFSend(this, attr);
  },
};
extend(AttributeMethods, Concern);
(
  AttributeMethods as unknown as { included(base: null, block: (this: object) => void): void }
).included(null, function (this: object) {
  classAttribute.call(this, "attributeAliases", { instanceWriter: false, default: {} });
  classAttribute.call(this, "attributeMethodPatterns", {
    instanceWriter: false,
    default: [new AttributeMethodPattern()],
  });
});

function answersWithAMethod(klass: unknown, name: string): boolean {
  const start = (klass as { prototype?: object }).prototype;
  for (
    let link: object | null = start ?? null;
    link;
    link = Object.getPrototypeOf(link) as object | null
  ) {
    const descriptor = Object.getOwnPropertyDescriptor(link, name);
    if (!descriptor) continue;
    return typeof descriptor.value === "function";
  }
  return false;
}

function isDefinedByAClassBody(klass: unknown, name: string): boolean {
  const start = (klass as { prototype?: object }).prototype;
  for (
    let link: object | null = start ?? null;
    link;
    link = Object.getPrototypeOf(link) as object | null
  ) {
    const own = Object.getOwnPropertyDescriptor(link, name);
    if (own === undefined || isWriteThroughCopy(own)) continue;
    return Object.hasOwn(link, "constructor");
  }
  return false;
}

/** @noRailsEquivalent PERMANENT */
export function completeHalfAccessor(
  klass: unknown,
  name: string,
  half: "get" | "set",
  fn: (this: never, ...args: never[]) => unknown,
): void {
  const proto = (klass as { prototype?: object }).prototype;
  if (proto == null) return;
  const desc = Object.getOwnPropertyDescriptor(proto, name);
  if (desc == null || "value" in desc || desc[half] != null) return;
  Object.defineProperty(proto, name, { ...desc, [half]: fn, configurable: true });
  rbClearMethodCache();
}

/** @noRailsEquivalent PERMANENT */
export function defineMethodAttribute(
  this: unknown,
  canonicalName: string,
  { owner, as = canonicalName }: { owner: CodeGenerator; as?: string },
): void {
  if (as === canonicalName && isDefinedByAClassBody(this, as)) return;
  AttrNames.defineAttributeAccessorMethod(owner, canonicalName, {}, (tempMethodName) => {
    owner.defineCachedMethod(tempMethodName, { namespace: "active_model", as }, (sources) => {
      sources.push((mod) => {
        Object.defineProperty(mod, tempMethodName, {
          get(
            this: ReadWriteHost &
              Pick<InstanceMethodsHost, "missingAttribute"> & {
                attribute(n: string): unknown;
                _attributes: { getAttribute(n: string): { isInitialized(): boolean } };
              },
          ) {
            if (!this._attributes.getAttribute(canonicalName).isInitialized()) {
              this.missingAttribute(canonicalName, rbFCaller());
            }
            return this.attribute(canonicalName);
          },
          set(this: ReadWriteHost, value: unknown) {
            this._writeAttribute(canonicalName, value);
          },
          configurable: true,
        });
      });
    });
  });
}
