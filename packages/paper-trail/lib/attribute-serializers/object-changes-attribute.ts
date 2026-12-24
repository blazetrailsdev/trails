import { isBlank } from "@blazetrails/activesupport";
import type { Base } from "@blazetrails/activerecord";
import { rbFArray } from "@blazetrails/ruby-compat/array";
import { eachPair, hashAset, slice } from "@blazetrails/ruby-compat/hash";
import { rbObjClone } from "@blazetrails/ruby-compat/include";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { CastAttributeSerializer } from "./cast-attribute-serializer.js";

type Attributes = Record<string, unknown> | Map<string, unknown>;

export class ObjectChangesAttribute {
  private readonly _itemClass: typeof Base;
  private readonly _encryptedAttributes: string[];

  constructor(itemClass: typeof Base) {
    this._itemClass = itemClass;

    this._encryptedAttributes = [...(this._itemClass.encryptedAttributes ?? [])].map(rbObjAsString);
  }

  serialize(changes: Attributes): Attributes {
    return this.alter(changes, "serialize");
  }

  deserialize(changes: Attributes): Attributes {
    return this.alter(changes, "deserialize");
  }

  /** @internal */
  private alter(changes: Attributes, serializationMethod: "serialize" | "deserialize"): Attributes {
    const changesToSerialize = this.isObjectChangesColIsJson()
      ? slice(changes as Map<string, unknown>, ...this._encryptedAttributes)
      : rbObjClone(changes);
    if (isBlank(changesToSerialize)) return changes;

    const serializer = new CastAttributeSerializer(this._itemClass);
    eachPair(changesToSerialize, (key, change) => {
      hashAset(
        changes as Map<string, unknown>,
        key,
        rbFArray(change).map((value) => serializer[serializationMethod](key, value)),
      );
    });

    return changes;
  }

  /** @internal */
  private isObjectChangesColIsJson(): boolean {
    return this._itemClass.paperTrail.versionClass.isObjectChangesColIsJson();
  }
}
