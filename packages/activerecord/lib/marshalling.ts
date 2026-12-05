import { ArgumentError } from "@blazetrails/activemodel";
import { isPresent } from "@blazetrails/activesupport";
import type { Hash } from "@blazetrails/ruby-compat/hash";
import {
  basicObjRespondTo,
  rbInspect,
  rbModDefineMethod,
  rbModMethodDefined,
  rbModRemoveMethod,
  rbObjSingletonClass,
} from "@blazetrails/ruby-compat/object";
import { reopenable } from "@blazetrails/ruby-compat/include";
import { AssociationNotFoundError } from "./associations/errors.js";
import { ActiveRecord } from "./namespaces.js";
import * as Marshalling from "./marshalling.js";

let _formatVersion: 6.1 | 7.1 = 6.1;

export function formatVersion(): 6.1 | 7.1 {
  return _formatVersion;
}

export function setFormatVersion(version: unknown): void {
  switch (version) {
    case 6.1:
      if (rbModMethodDefined(Methods, "marshalDump")) rbModRemoveMethod(Methods, "marshalDump");
      break;
    case 7.1:
      rbModDefineMethod(Methods, "marshalDump", Methods._marshalDump71);
      break;
    default:
      throw new ArgumentError(`Unknown marshalling format: ${rbInspect(version)}`);
  }
  _formatVersion = version;
}

interface MarshallingReflection {
  name: string;
}

interface MarshallingAssociation {
  isLoaded(): boolean;
  target: unknown;
}

interface MarshallingHost {
  constructor: {
    reflectOnAllAssociations(): MarshallingReflection[];
    attributesBuilder(): { buildFromDatabase(values: Record<string, unknown>): unknown };
  };
  attributesForDatabase(): Record<string, unknown> | Hash<string, unknown>;
  isNewRecord(): boolean;
  isAssociationCached(name: string): boolean;
  association(name: string): MarshallingAssociation;
  initWithAttributes(attributes: unknown, newRecord: boolean): void;
}

export const Methods = {
  _marshalDump71(this: MarshallingHost): unknown[] {
    const payload: unknown[] = [this.attributesForDatabase(), this.isNewRecord()];

    const cachedAssociations = this.constructor.reflectOnAllAssociations().filter((reflection) => {
      if (this.isAssociationCached(reflection.name)) {
        const association = this.association(reflection.name);
        return association.isLoaded() || isPresent(association.target);
      }
      return false;
    });

    if (cachedAssociations.length !== 0) {
      payload.push(
        cachedAssociations.map((reflection) => [
          reflection.name,
          this.association(reflection.name).target,
        ]),
      );
    }

    return payload;
  },

  /**
   * @inventedArm loop — PERMANENT
   * @inventedArm if — PERMANENT
   * @inventedArm keys — PERMANENT
   * @inventedArm basicObjRespondTo — PERMANENT
   * @inventedArm rbObjSingletonClass — PERMANENT
   * @inventedArm defineAttributeMethod — PERMANENT
   */
  marshalLoad(this: MarshallingHost, state: unknown[]): void {
    const [attributesFromDatabase, newRecord, associations] = state as [
      Record<string, unknown>,
      boolean,
      [string, unknown][] | undefined,
    ];

    const attributes = this.constructor
      .attributesBuilder()
      .buildFromDatabase(attributesFromDatabase);
    for (const name of Object.keys(attributesFromDatabase)) {
      if (!basicObjRespondTo(this, name)) {
        (
          rbObjSingletonClass(this) as unknown as { defineAttributeMethod(name: string): void }
        ).defineAttributeMethod(name);
      }
    }
    this.initWithAttributes(attributes, newRecord);

    if (associations != null) {
      for (const [name, target] of associations) {
        try {
          this.association(name).target = target;
        } catch (e) {
          if (!(e instanceof AssociationNotFoundError)) throw e;
        }
      }
    }
  },
};

Object.defineProperty(Methods, reopenable, {
  /** @noRailsEquivalent PERMANENT */
  value: true,
});

declare module "./base.js" {
  interface Base {
    _marshalDump71(): unknown[];
    marshalDump?(): unknown[];
    marshalLoad(state: unknown[]): void;
  }
}

ActiveRecord.Marshalling = Marshalling;
