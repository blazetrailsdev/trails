import { isBlank } from "@blazetrails/activesupport";
import type { Base } from "@blazetrails/activerecord";
import { eachPair, hashAset, slice } from "@blazetrails/ruby-compat/hash";
import { rbObjAsString } from "@blazetrails/ruby-compat/object";
import { CastAttributeSerializer } from "./cast-attribute-serializer.js";

type Attributes = Record<string, unknown> | Map<string, unknown>;

export class ObjectAttribute {
  private readonly _modelClass: typeof Base;
  private readonly _encryptedAttributes: string[];

  constructor(modelClass: typeof Base) {
    this._modelClass = modelClass;

    this._encryptedAttributes = [...(this._modelClass.encryptedAttributes ?? [])].map(
      rbObjAsString,
    );
  }

  serialize(attributes: Attributes): Attributes {
    return this.alter(attributes, "serialize");
  }

  deserialize(attributes: Attributes): Attributes {
    return this.alter(attributes, "deserialize");
  }

  /** @internal */
  private alter(
    attributes: Attributes,
    serializationMethod: "serialize" | "deserialize",
  ): Attributes {
    const attributesToSerialize = this.isObjectColIsJson()
      ? slice(attributes as Map<string, unknown>, ...this._encryptedAttributes)
      : attributes;
    if (isBlank(attributesToSerialize)) return attributes;

    const serializer = new CastAttributeSerializer(this._modelClass);
    eachPair(attributesToSerialize, (key, value) => {
      hashAset(
        attributes as Map<string, unknown>,
        key,
        serializer[serializationMethod](key, value),
      );
    });

    return attributes;
  }

  /** @internal */
  private isObjectColIsJson(): boolean {
    return this._modelClass.paperTrail.versionClass.isObjectColIsJson();
  }
}
