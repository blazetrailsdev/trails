import { rbModDefineMethod } from "@blazetrails/ruby-compat/object";
import { Association, type AssociationInstanceHost } from "./association.js";
import { Builder } from "../../namespaces.js";
import type { AbstractModel } from "../../base.js";
import type { AssociationReflection } from "../../reflection.js";

export class SingularAssociation extends Association {
  /** @internal */
  protected static override validOptions(options: Record<string, unknown>): string[] {
    return [...super.validOptions(options), "required", "touch"];
  }

  /** @internal */
  protected static override defineAccessors(model: any, reflection: any): void {
    super.defineAccessors(model, reflection);
    const mixin: object = model.generatedAssociationMethods();
    const name = reflection.name;
    const cap = name.charAt(0).toUpperCase() + name.slice(1);

    if (!reflection.options?.polymorphic) {
      this.defineConstructors(mixin, name);
    }

    rbModDefineMethod(mixin, `reload${cap}`, function (this: AssociationInstanceHost) {
      const association = this.association(name);
      this.deprecatedAssociationsApiGuard(association, `reload${cap}`);
      return association.forceReloadReader();
    });
    rbModDefineMethod(mixin, `reset${cap}`, function (this: AssociationInstanceHost) {
      const association = this.association(name);
      this.deprecatedAssociationsApiGuard(association, `reset${cap}`);
      return association.reset();
    });
  }

  /** @internal */
  protected static defineConstructors(mixin: object, name: string): void {
    const cap = name.charAt(0).toUpperCase() + name.slice(1);
    rbModDefineMethod(
      mixin,
      `build${cap}`,
      function (this: AssociationInstanceHost, ...args: unknown[]) {
        const association = this.association(name);
        this.deprecatedAssociationsApiGuard(association, `build${cap}`);
        return association.build(...args);
      },
    );
    rbModDefineMethod(
      mixin,
      `create${cap}`,
      function (this: AssociationInstanceHost, ...args: unknown[]) {
        const association = this.association(name);
        this.deprecatedAssociationsApiGuard(association, `create${cap}`);
        return association.create(...args);
      },
    );
    rbModDefineMethod(
      mixin,
      `create${cap}Bang`,
      function (this: AssociationInstanceHost, ...args: unknown[]) {
        const association = this.association(name);
        this.deprecatedAssociationsApiGuard(association, `create${cap}Bang`);
        return association.createBang(...args);
      },
    );
  }

  static override defineCallbacks(model: AbstractModel, reflection: AssociationReflection): void {
    super.defineCallbacks(model, reflection);

    if (reflection.isDeprecated() && reflection.options.touch) {
      model.beforeSave((o: AssociationInstanceHost) =>
        o.reportDeprecatedAssociation(reflection, { context: ":touch has a side effect here" }),
      );

      model.beforeDestroy((o: AssociationInstanceHost) =>
        o.reportDeprecatedAssociation(reflection, { context: ":touch has a side effect here" }),
      );
    }
  }
}

Builder.SingularAssociation = SingularAssociation;
