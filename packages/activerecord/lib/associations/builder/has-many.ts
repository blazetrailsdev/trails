import { CollectionAssociation } from "./collection-association.js";
import { Builder } from "../../namespaces.js";

export class HasMany extends CollectionAssociation {
  /** @internal */
  protected static override macro(): "hasMany" {
    return "hasMany";
  }

  /** @internal */
  protected static override validOptions(options: Record<string, unknown>): string[] {
    const valid = [
      ...super.validOptions(options),
      "counterCache",
      "joinTable",
      "indexErrors",
      "as",
      "through",
    ];
    if (options.as) valid.push("foreignType");
    if (options.through) valid.push("source", "sourceType", "disableJoins");
    if (options.dependent === "destroyAsync") valid.push("ensuringOwnerWas");
    return valid;
  }

  /** @internal */
  protected static override validDependentOptions(): string[] {
    return [
      "destroy",
      "deleteAll",
      "nullify",
      "restrictWithError",
      "restrictWithException",
      "destroyAsync",
    ];
  }
}

Builder.HasMany = HasMany;
