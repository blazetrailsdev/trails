import { rbModDefineMethod } from "@blazetrails/ruby-compat/object";
import { Association, type AssociationInstanceHost } from "./association.js";
import { Builder } from "../../namespaces.js";

export class SingularAssociation extends Association {
  static override validOptions(options: Record<string, unknown>): string[] {
    return [...super.validOptions(options), "required", "touch"];
  }

  static override defineAccessors(model: any, reflection: any): void {
    super.defineAccessors(model, reflection);
    const mixin: object = model.generatedAssociationMethods();
    const name = reflection.name;
    const cap = name.charAt(0).toUpperCase() + name.slice(1);

    if (!reflection.options?.polymorphic) {
      this.defineConstructors(mixin, name);
    }

    rbModDefineMethod(mixin, `reload${cap}`, function (this: AssociationInstanceHost) {
      return this.association(name).forceReloadReader();
    });
    rbModDefineMethod(mixin, `reset${cap}`, function (this: AssociationInstanceHost) {
      return this.association(name).reset();
    });
  }

  static defineConstructors(mixin: object, name: string): void {
    const cap = name.charAt(0).toUpperCase() + name.slice(1);
    rbModDefineMethod(
      mixin,
      `build${cap}`,
      function (this: AssociationInstanceHost, ...args: unknown[]) {
        return this.association(name).build(...args);
      },
    );
    rbModDefineMethod(
      mixin,
      `create${cap}`,
      function (this: AssociationInstanceHost, ...args: unknown[]) {
        return this.association(name).create(...args);
      },
    );
    rbModDefineMethod(
      mixin,
      `create${cap}Bang`,
      function (this: AssociationInstanceHost, ...args: unknown[]) {
        return this.association(name).createBang(...args);
      },
    );
  }
}

Builder.SingularAssociation = SingularAssociation;
