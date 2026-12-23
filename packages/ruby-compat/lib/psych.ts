import { constSet } from "./include.js";
/* eslint-disable @typescript-eslint/no-namespace -- Ruby's `Psych` module is a
   namespace of module functions and classes; ESM syntax cannot spell `Psych.dump`. */
import type { PsychIO } from "./psych-adapter.js";
import { Coder as PsychCoder } from "./psych/coder.js";
import { ClassLoader as PsychClassLoader } from "./psych/class-loader.js";
import {
  AliasesNotEnabled as PsychAliasesNotEnabled,
  AnchorNotDefined as PsychAnchorNotDefined,
  BadAlias as PsychBadAlias,
  DisallowedClass as PsychDisallowedClass,
  Exception as PsychException,
} from "./psych/exception.js";
import { SyntaxError as PsychSyntaxError } from "./psych/syntax-error.js";
import { ScalarScanner as PsychScalarScanner } from "./psych/scalar-scanner.js";
import { NoAliasRuby, ToRuby } from "./psych/visitors/to-ruby.js";
import { Omap as PsychOmap } from "./psych/omap.js";
import { isPlainHash, rbModToS, TopLevel } from "./object.js";
import { File } from "./file.js";
import { IO } from "./io.js";

import { Emitter as VisitorsEmitter } from "./psych/visitors/emitter.js";
import { Parser as PsychParser } from "./psych/parser.js";
import { TreeBuilder as PsychTreeBuilder } from "./psych/tree-builder.js";
import { DepthFirst } from "./psych/visitors/depth-first.js";
import { Alias as NodesAlias } from "./psych/nodes/alias.js";
import { Document as NodesDocument } from "./psych/nodes/document.js";
import { Mapping as NodesMapping } from "./psych/nodes/mapping.js";
import { Node as NodesNode } from "./psych/nodes/node.js";
import { Scalar as NodesScalar } from "./psych/nodes/scalar.js";
import { Sequence as NodesSequence } from "./psych/nodes/sequence.js";
import { Stream as NodesStream } from "./psych/nodes/stream.js";
import { Emitter as PsychEmitter } from "./psych/emitter.js";
import { DocumentStream } from "./psych/handlers/document-stream.js";
import { RestrictedYAMLTree, YAMLTree, type YAMLTreeOptions } from "./psych/visitors/yaml-tree.js";

export { coderTag } from "./psych/coder.js";

/**
 * Ruby's stdlib `Psych` module (`vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:234`).
 *
 * @noRailsEquivalent PERMANENT
 */
export namespace Psych {
  /**
   * `Psych::Exception` (`vendor/ruby/v3.3.11/ext/psych/lib/psych/exception.rb:3`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export const Exception = PsychException;
  export type Exception = PsychException;

  /**
   * `Psych::BadAlias` (`vendor/ruby/v3.3.11/ext/psych/lib/psych/exception.rb:6`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export const BadAlias = PsychBadAlias;
  export type BadAlias = PsychBadAlias;

  /**
   * `Psych::AliasesNotEnabled` (`vendor/ruby/v3.3.11/ext/psych/lib/psych/exception.rb:10`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export const AliasesNotEnabled = PsychAliasesNotEnabled;
  export type AliasesNotEnabled = PsychAliasesNotEnabled;

  /**
   * `Psych::AnchorNotDefined` (`vendor/ruby/v3.3.11/ext/psych/lib/psych/exception.rb:17`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export const AnchorNotDefined = PsychAnchorNotDefined;
  export type AnchorNotDefined = PsychAnchorNotDefined;

  /**
   * `Psych::DisallowedClass` (`vendor/ruby/v3.3.11/ext/psych/lib/psych/exception.rb:23`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export const DisallowedClass = PsychDisallowedClass;
  export type DisallowedClass = PsychDisallowedClass;

  /**
   * `Psych::SyntaxError` (`vendor/ruby/v3.3.11/ext/psych/lib/psych/syntax_error.rb:5`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export const SyntaxError = PsychSyntaxError;
  export type SyntaxError = PsychSyntaxError;

  /**
   * `Psych::Coder` (`vendor/ruby/v3.3.11/ext/psych/lib/psych/coder.rb:9`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export const Coder = PsychCoder;
  export type Coder = PsychCoder;

  /**
   * `Psych::Omap` (`vendor/ruby/v3.3.11/ext/psych/lib/psych/omap.rb:3`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export const Omap = PsychOmap;
  export type Omap<K = unknown, V = unknown> = PsychOmap<K, V>;

  /**
   * `Psych::ClassLoader` (`vendor/ruby/v3.3.11/ext/psych/lib/psych/class_loader.rb:6`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export const ClassLoader = PsychClassLoader;
  export type ClassLoader = PsychClassLoader;

  /**
   * `Psych::ScalarScanner` (`vendor/ruby/v3.3.11/ext/psych/lib/psych/scalar_scanner.rb:7`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export const ScalarScanner = PsychScalarScanner;
  export type ScalarScanner = PsychScalarScanner;

  /**
   * `Psych::Visitors` (`vendor/ruby/v3.3.11/ext/psych/lib/psych/visitors/to_ruby.rb:11`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export const Visitors = {
    get ToRuby() {
      return ToRuby;
    },
    get NoAliasRuby() {
      return NoAliasRuby;
    },
    get YAMLTree() {
      return YAMLTree;
    },
    get RestrictedYAMLTree() {
      return RestrictedYAMLTree;
    },
    get Emitter() {
      return VisitorsEmitter;
    },
    get DepthFirst() {
      return DepthFirst;
    },
  };

  /**
   * `Psych::Nodes` (`vendor/ruby/v3.3.11/ext/psych/lib/psych/nodes.rb:76`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export const Nodes = {
    get Alias() {
      return NodesAlias;
    },
    get Document() {
      return NodesDocument;
    },
    get Mapping() {
      return NodesMapping;
    },
    get Node() {
      return NodesNode;
    },
    get Scalar() {
      return NodesScalar;
    },
    get Sequence() {
      return NodesSequence;
    },
    get Stream() {
      return NodesStream;
    },
  };

  /**
   * `Psych::Emitter` (`vendor/ruby/v3.3.11/ext/psych/psych_emitter.c:527`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export const Emitter = PsychEmitter;

  /**
   * `Psych.load_tags` (`vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:736,741`): a tag to
   * the name of the class it loads as. Ruby's `attr_accessor`, so `Psych.loadTags = {}`
   * replaces it.
   *
   * @noRailsEquivalent PERMANENT
   */
  export declare let loadTags: Record<string, string>;
  Psych.loadTags = Object.create(null) as Record<string, string>;

  /**
   * `Psych.dump_tags` (`vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:737,742`): a class to
   * the tag it dumps under.
   *
   * @noRailsEquivalent PERMANENT
   */
  export declare let dumpTags: Map<object, string>;
  Psych.dumpTags = new Map();

  /**
   * `Psych.domain_types` (`vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:738,743`): a tag
   * key to `[key, block]`, the block called with the key and the loaded value.
   *
   * @noRailsEquivalent PERMANENT
   */
  export declare let domainTypes: Record<
    string,
    [string, (typeTag: string, value: unknown) => unknown]
  >;
  Psych.domainTypes = Object.create(null) as Record<string, never>;

  /**
   * `Psych.add_builtin_type` (`vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:682-686`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export function addBuiltinType(
    typeTag: string,
    block: (typeTag: string, value: unknown) => unknown,
  ): void {
    const domain = "yaml.org,2002";
    const key = ["tag", domain, typeTag].join(":");
    Psych.domainTypes[key] = [key, block];
  }

  /**
   * `Psych.dump` (`vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:505-514`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export function dump(o: unknown, io?: YAMLTreeOptions | null, options?: YAMLTreeOptions): string;
  export function dump<T extends PsychIO>(o: unknown, io: T, options?: YAMLTreeOptions): T;
  export function dump(
    o: unknown,
    io: PsychIO | YAMLTreeOptions | null = null,
    options: YAMLTreeOptions = {},
  ): string | PsychIO {
    if (isPlainHash(io)) {
      options = io;
      io = null;
    }

    const visitor = YAMLTree.create(options);
    visitor.push(o);
    return visitor.tree.yaml(io as PsychIO | null, options);
  }

  /**
   * `Psych.safe_dump` (`vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:578-587`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export function safeDump(
    o: unknown,
    io?: YAMLTreeOptions | null,
    options?: YAMLTreeOptions,
  ): string;
  export function safeDump<T extends PsychIO>(o: unknown, io: T, options?: YAMLTreeOptions): T;
  export function safeDump(
    o: unknown,
    io: PsychIO | YAMLTreeOptions | null = null,
    options: YAMLTreeOptions = {},
  ): string | PsychIO {
    if (isPlainHash(io)) {
      options = io;
      io = null;
    }

    const visitor = RestrictedYAMLTree.create(options);
    visitor.push(o);
    return visitor.tree.yaml(io as PsychIO | null, options);
  }

  /**
   * `Psych.unsafe_load` (`vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:271`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export function unsafeLoad(
    yamlString: string | Uint8Array | IO,
    {
      filename = null as string | null,
      fallback = false,
      symbolizeNames = false,
      freeze = false,
      strictInteger = false,
    }: {
      filename?: string | null;
      fallback?: unknown;
      symbolizeNames?: boolean;
      freeze?: boolean;
      strictInteger?: boolean;
    } = {},
  ): unknown {
    const result = parse(yamlString, { filename });
    if (!result) return fallback;
    return result.toRuby({ symbolizeNames, freeze, strictInteger });
  }

  /**
   * `Psych.parse` (`vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:398-404`).
   * The block's `return node` leaves `parse_stream` before the parser reads the
   * next document, so it is thrown out of the block here.
   *
   * @inventedArm try — PERMANENT
   * @inventedArm throw — PERMANENT
   * @noRailsEquivalent PERMANENT
   */
  export function parse(
    yaml: string | Uint8Array | IO,
    { filename = null as string | null } = {},
  ): NodesDocument | false {
    const done = {};
    try {
      parseStream(yaml, { filename }, (node) => {
        throw Object.assign(done, { node });
      });
    } catch (e) {
      if (e !== done) throw e;
      return (done as { node: NodesDocument }).node;
    }
    return false;
  }

  /**
   * `Psych.parser` (`vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:419-421`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export function parser(): PsychParser {
    return new PsychParser(new PsychTreeBuilder());
  }

  /**
   * `Psych.parse_stream` (`vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:452-461`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export function parseStream(
    yaml: string | Uint8Array | IO,
    { filename = null as string | null } = {},
    block?: (node: NodesDocument) => unknown,
  ): NodesStream | PsychParser {
    if (block) {
      const parser = new PsychParser(new DocumentStream(block));
      return parser.parse(yaml, filename);
    } else {
      const parser = Psych.parser();
      parser.parse(yaml, filename);
      return (parser.handler as PsychTreeBuilder).root!;
    }
  }

  /**
   * `Psych.safe_load` (`vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:322`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export function safeLoad(
    yamlString: string | Uint8Array | IO,
    {
      permittedClasses = [] as unknown[],
      permittedSymbols = [] as string[],
      aliases = false,
      filename = null as string | null,
      fallback = null,
      symbolizeNames = false,
      freeze = false,
      strictInteger = false,
    }: {
      permittedClasses?: unknown[];
      permittedSymbols?: string[];
      aliases?: boolean;
      filename?: string | null;
      fallback?: unknown;
      symbolizeNames?: boolean;
      freeze?: boolean;
      strictInteger?: boolean;
    } = {},
  ): unknown {
    const result = parse(yamlString, { filename });
    if (!result) return fallback;

    const classLoader = new PsychClassLoader.Restricted(
      permittedClasses.map((klass) =>
        typeof klass === "string" ? klass : rbModToS(klass as new () => unknown),
      ),
      permittedSymbols.map(String),
    );
    const scanner = new PsychScalarScanner(classLoader, { strictInteger });
    const visitor = aliases
      ? new ToRuby(scanner, classLoader, { symbolizeNames, freeze })
      : new NoAliasRuby(scanner, classLoader, { symbolizeNames, freeze });
    return visitor.accept(result);
  }

  /**
   * `Psych.load` (`vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:368-377`). trails has no
   * `Symbol` class, so `permitted_classes: [Symbol]` names it, which
   * `permitted_classes.map(&:to_s)` (`:326`) reads the same.
   *
   * @noRailsEquivalent PERMANENT
   */
  export function load(
    yamlString: string | Uint8Array | IO,
    {
      permittedClasses = ["Symbol"] as unknown[],
      permittedSymbols = [] as string[],
      aliases = false,
      filename = null as string | null,
      fallback = null,
      symbolizeNames = false,
      freeze = false,
      strictInteger = false,
    }: {
      permittedClasses?: unknown[];
      permittedSymbols?: string[];
      aliases?: boolean;
      filename?: string | null;
      fallback?: unknown;
      symbolizeNames?: boolean;
      freeze?: boolean;
      strictInteger?: boolean;
    } = {},
  ): unknown {
    return safeLoad(yamlString, {
      permittedClasses,
      permittedSymbols,
      aliases,
      filename,
      fallback,
      symbolizeNames,
      freeze,
      strictInteger,
    });
  }

  /**
   * `Psych.unsafe_load_file` (`vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:647-651`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export function unsafeLoadFile(
    filename: string,
    kwargs: Omit<NonNullable<Parameters<typeof unsafeLoad>[1]>, "filename"> = {},
  ): unknown {
    return File.open(filename, "r:bom|utf-8", (f) => unsafeLoad(f, { filename, ...kwargs }));
  }

  /**
   * `Psych.load_file` (`vendor/ruby/v3.3.11/ext/psych/lib/psych.rb:669-673`).
   *
   * @noRailsEquivalent PERMANENT
   */
  export function loadFile(
    filename: string,
    kwargs: Omit<NonNullable<Parameters<typeof load>[1]>, "filename"> = {},
  ): unknown {
    return File.open(filename, "r:bom|utf-8", (f) => load(f, { filename, ...kwargs }));
  }
}

constSet(TopLevel, "Psych", Psych);
constSet(Psych, "Exception", Psych.Exception);
constSet(Psych, "BadAlias", Psych.BadAlias);
constSet(Psych, "AliasesNotEnabled", Psych.AliasesNotEnabled);
constSet(Psych, "AnchorNotDefined", Psych.AnchorNotDefined);
constSet(Psych, "DisallowedClass", Psych.DisallowedClass);
constSet(Psych, "SyntaxError", Psych.SyntaxError);
