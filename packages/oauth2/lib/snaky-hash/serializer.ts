import type { Mash } from "@blazetrails/hashie/mash.js";
import { Enumerator } from "@blazetrails/ruby-compat/enumerator";
import { Hash } from "@blazetrails/ruby-compat/hash";
import {
  classModule,
  extend,
  extended,
  include,
  rbObjIsKindOf,
} from "@blazetrails/ruby-compat/include";
import { JSON } from "@blazetrails/ruby-compat/json";
import { rbModMethodDefined } from "@blazetrails/ruby-compat/object";
import { Extensions } from "./extensions.js";

export type ExtendedMod = {
  loadValueExtensions(): Extensions;
  loadExtensions(): Extensions;
  dumpValueExtensions(): Extensions;
  dumpExtensions(): Extensions;
  loadHashExtensions(): Extensions;
  dumpHashExtensions(): Extensions;
};

type Host = ExtendedMod & {
  _loadValueExtensions?: Extensions;
  _dumpValueExtensions?: Extensions;
  _loadHashExtensions?: Extensions;
  _dumpHashExtensions?: Extensions;
};

type SerializedClass = Serializer & {
  new (sourceHash?: object): Mash;
  get(sourceHash?: object): Mash;
};

export class Modulizer {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static toExtendedMod(): ExtendedMod {
    return {
      /** @noRailsEquivalent PERMANENT */
      loadValueExtensions(this: Host) {
        if (!Object.hasOwn(this, "_loadValueExtensions"))
          this._loadValueExtensions = new Extensions();
        return this._loadValueExtensions!;
      },

      /** @noRailsEquivalent PERMANENT */
      loadExtensions(this: Host) {
        return this.loadValueExtensions();
      },

      /** @noRailsEquivalent PERMANENT */
      dumpValueExtensions(this: Host) {
        if (!Object.hasOwn(this, "_dumpValueExtensions"))
          this._dumpValueExtensions = new Extensions();
        return this._dumpValueExtensions!;
      },

      /** @noRailsEquivalent PERMANENT */
      dumpExtensions(this: Host) {
        return this.dumpValueExtensions();
      },

      /** @noRailsEquivalent PERMANENT */
      loadHashExtensions(this: Host) {
        if (!Object.hasOwn(this, "_loadHashExtensions"))
          this._loadHashExtensions = new Extensions();
        return this._loadHashExtensions!;
      },

      /** @noRailsEquivalent PERMANENT */
      dumpHashExtensions(this: Host) {
        if (!Object.hasOwn(this, "_dumpHashExtensions"))
          this._dumpHashExtensions = new Extensions();
        return this._dumpHashExtensions!;
      },
    };
  }
}

export class BackportedInstanceMethods {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  transformValues(this: Mash, block?: (value: unknown) => unknown): unknown {
    if (block === undefined) {
      return new Enumerator(this, "transformValues", [], () => this.size);
    }
    if (this.isEmpty()) return {};
    const result = new (this.constructor as new () => Mash)();
    this.each((key: unknown, value: unknown) => {
      result.set(key, block(value));
    });
    return result;
  }
}

export class ConvenienceInstanceMethods {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  dump(this: object): string {
    return (this.constructor as unknown as Serializer).dump(this);
  }
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface Serializer extends ExtendedMod {}

export class Serializer {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;
  static readonly Modulizer: typeof Modulizer = Modulizer;
  static readonly BackportedInstanceMethods: typeof BackportedInstanceMethods =
    BackportedInstanceMethods;
  static readonly ConvenienceInstanceMethods: typeof ConvenienceInstanceMethods =
    ConvenienceInstanceMethods;

  /** @noRailsEquivalent PERMANENT */
  static [extended](base: typeof Mash): void {
    const extendedModule = Modulizer.toExtendedMod();
    extend(base, extendedModule);
    include(base, ConvenienceInstanceMethods);
    if (!rbModMethodDefined(base, "transformValues")) {
      include(base, BackportedInstanceMethods);
    }
  }

  dump(obj: object): string {
    const hash = this.dumpHash(obj);
    return JSON.generate(hash);
  }

  load(this: SerializedClass, rawHash: unknown): Mash {
    const hash = JSON.parse((this.presence(rawHash) ?? "{}") as string) as object;
    return this.loadHash(new this(hash)) as Mash;
  }

  /** @internal */
  isBlank(value: unknown): boolean {
    if (value == null) return true;
    if (typeof value === "string" && value === "") return true;

    return false;
  }

  /** @internal */
  presence(value: unknown): unknown {
    return this.isBlank(value) ? null : value;
  }

  /** @internal */
  dumpHash(hash: object): Mash {
    return (
      this.dumpHashExtensions().run((this as unknown as SerializedClass).get(hash)) as Mash
    ).transformValues((value) => this.dumpValue(value));
  }

  /** @internal */
  dumpValue(value: unknown): unknown {
    if (this.isBlank(value)) {
      return value;
    }

    if (rbObjIsKindOf(value, Hash)) {
      return this.dumpHash(value as object);
    }

    if (Array.isArray(value)) {
      return value.map((v) => this.dumpValue(v)).filter((v) => v != null);
    }

    return this.dumpExtensions().run(value);
  }

  /**
   * @internal
   * @missingRailsCall new — PERMANENT
   */
  loadHash(hash: object): unknown {
    const ran = this.loadHashExtensions().run((this as unknown as SerializedClass).get(hash));
    if (!rbObjIsKindOf(ran, Hash)) return this.loadValue(ran);

    const res = (this as unknown as SerializedClass)
      .get(ran as object)
      .transformValues((value) => this.loadValue(value));

    return res;
  }

  /** @internal */
  loadValue(value: unknown): unknown {
    if (this.isBlank(value)) {
      return value;
    }

    if (rbObjIsKindOf(value, Hash)) {
      return this.loadHash(value as object);
    }

    if (Array.isArray(value)) {
      return value.map((v) => this.loadValue(v)).filter((v) => v != null);
    }

    return this.loadExtensions().run(value);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => Serializer, null, "SnakyHash::Serializer"],
  [() => BackportedInstanceMethods, null, "SnakyHash::Serializer::BackportedInstanceMethods"],
  [() => ConvenienceInstanceMethods, null, "SnakyHash::Serializer::ConvenienceInstanceMethods"],
  [() => Modulizer, null, "SnakyHash::Serializer::Modulizer"],
]);
