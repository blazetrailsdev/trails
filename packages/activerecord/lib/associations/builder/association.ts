import type { MacroType, AssociationReflection } from "../../reflection.js";
import { ArgumentError, assigningSynchronously } from "@blazetrails/activemodel";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import {
  rbModDefineMethod,
  rbModMethodDefined,
  rbObjIvarGet,
  rbObjIvarSet,
} from "@blazetrails/ruby-compat/object";
import { assertValidKeys, kernelArray } from "@blazetrails/activesupport";
import { ConfigurationError } from "../../errors.js";
import * as Reflection from "../../reflection.js";
import { Builder } from "../../namespaces.js";
import type { AbstractModel } from "../../base.js";

/** @internal */
export interface AssociationInstanceHost {
  association(name: string): AssociationProxyLike;
  deprecatedAssociationsApiGuard(association: AssociationProxyLike, methodName: string): void;
  reportDeprecatedAssociation(
    reflection: AssociationReflection,
    options: { context: string },
  ): void;
  [assigningSynchronously]?: boolean;
}

/** @internal */
export interface AssociationProxyLike {
  reader: unknown;
  writer(value: unknown): unknown;
  syncWrite(value: unknown): void;
  idsReader(): unknown;
  idsWriter(ids: unknown): void;
  forceReloadReader(): unknown;
  reset(): unknown;
  build(...args: unknown[]): unknown;
  create(...args: unknown[]): unknown;
  createBang(...args: unknown[]): unknown;
  isTargetChanged(): boolean;
  isTargetPreviouslyChanged(): boolean;
}

type ExtensionModule = {
  validOptions: () => string[];
  build: (model: AbstractModel, reflection: AssociationReflection) => void;
};

export class Association {
  static extensions: ExtensionModule[] = [];

  static readonly VALID_OPTIONS: readonly string[] = [
    "anonymousClass",
    "primaryKey",
    "foreignKey",
    "dependent",
    "validate",
    "inverseOf",
    "strictLoading",
    "queryConstraints",
    "deprecated",
  ];

  static build(
    model: AbstractModel,
    name: string,
    scope: AssociationReflection["scope"],
    options: Record<string, unknown> = {},
    block?: (mod: Record<string, unknown>) => void,
  ): any {
    if (model.isDangerousAttributeMethod(name)) {
      throw new ArgumentError(
        `You tried to define an association named ${name} on the model ${model.name}, but ` +
          `this will conflict with a method ${name} already defined by Active Record. ` +
          `Please choose a different association name.`,
      );
    }

    const reflection = this.createReflection(model, name, scope, options, block);
    this.defineAccessors(model, reflection);
    this.defineCallbacks(model, reflection);
    this.defineValidations(model, reflection);
    this.defineChangeTrackingMethods(model, reflection);
    return reflection;
  }

  static createReflection(
    model: AbstractModel,
    name: string,
    scope: AssociationReflection["scope"],
    options: Record<string, unknown>,
    block?: (mod: Record<string, unknown>) => void,
  ): any {
    if (typeof name !== "string") {
      throw new ArgumentError("association names must be a Symbol");
    }

    this.validateOptions(options);

    const extension = this.defineExtensions(model, name, block);
    if (extension) options.extend = [...kernelArray(options.extend), extension];

    scope = this.buildScope(scope);

    const macro = this.macro();
    return Reflection.create(macro, name, scope, options, model);
  }

  /** @internal */
  protected static buildScope(
    scope: AssociationReflection["scope"],
  ): AssociationReflection["scope"] {
    if (scope && scope.length === 0) {
      const orig = scope;
      return function (this: unknown) {
        return orig.call(this);
      };
    }
    return scope;
  }

  /** @internal */
  protected static macro(): Exclude<MacroType, "composedOf"> {
    // @nie disposition=keep-as-strategy-hook rails=activerecord/lib/active_record/associations/builder/association.rb:62
    throw new NotImplementedError();
  }

  /** @internal */
  protected static validOptions(_options: Record<string, unknown>): string[] {
    return [...this.VALID_OPTIONS, ...Association.extensions.flatMap((ext) => ext.validOptions())];
  }

  /** @internal */
  protected static validateOptions(options: Record<string, unknown>): void {
    assertValidKeys(options, this.validOptions(options));
  }

  /** @internal */
  protected static defineExtensions(
    _model: AbstractModel,
    _name: string,
    _block?: (mod: Record<string, unknown>) => void,
  ): any {
    return undefined;
  }

  /** @internal */
  protected static defineCallbacks(model: AbstractModel, reflection: AssociationReflection): void {
    const dependent = reflection.options.dependent as string | undefined;
    if (dependent) {
      this.checkDependentOptions(dependent, model);
      this.addDestroyCallbacks(model, reflection);
      this.addAfterCommitJobsCallback(model, dependent);
    }

    for (const extension of Association.extensions) {
      extension.build(model, reflection);
    }
  }

  /** @internal */
  protected static defineAccessors(model: AbstractModel, reflection: AssociationReflection): void {
    const mixin: object = model.generatedAssociationMethods();
    const name = reflection.name;
    this.defineReaders(mixin, name);
    this.defineWriters(mixin, name);
  }

  /** @internal */
  protected static defineReaders(mixin: object, name: string): void {
    rbModDefineMethod(mixin, name, {
      get(this: AssociationInstanceHost) {
        const association = this.association(name);
        this.deprecatedAssociationsApiGuard(association, name);
        return association.reader;
      },
      set: Object.getOwnPropertyDescriptor(mixin, name)?.set,
    });
  }

  /**
   * @internal
   * @inventedArm if — PERMANENT
   */
  protected static defineWriters(mixin: object, name: string): void {
    const cap = name.charAt(0).toUpperCase() + name.slice(1);
    for (const methodName of [`${name}=`, `set${cap}`]) {
      rbModDefineMethod(
        mixin,
        methodName,
        function (this: AssociationInstanceHost, value: unknown) {
          const association = this.association(name);
          this.deprecatedAssociationsApiGuard(association, `${name}=`);
          if (this[assigningSynchronously]) return association.syncWrite(value);
          return association.writer(value);
        },
      );
    }
    rbModDefineMethod(mixin, name, {
      get: Object.getOwnPropertyDescriptor(mixin, name)?.get,
      set(this: AssociationInstanceHost, value: unknown) {
        const association = this.association(name);
        this.deprecatedAssociationsApiGuard(association, `${name}=`);
        association.syncWrite(value);
      },
    });
  }

  /** @internal */
  protected static defineValidations(
    _model: AbstractModel,
    _reflection: AssociationReflection,
  ): void {}

  /** @internal */
  protected static defineChangeTrackingMethods(
    _model: AbstractModel,
    _reflection: AssociationReflection,
  ): void {}

  /** @internal */
  protected static validDependentOptions(): string[] {
    // @nie disposition=keep-as-strategy-hook rails=activerecord/lib/active_record/associations/builder/association.rb:127
    throw new NotImplementedError();
  }

  /** @internal */
  protected static checkDependentOptions(dependent: string, model: AbstractModel): void {
    if (dependent === "destroyAsync" && !model.destroyAssociationAsyncJob) {
      const errMessage =
        "A valid destroy_association_async_job is required to use `dependent: :destroyAsync` on associations";
      throw new ConfigurationError(errMessage);
    }
    const validOptions = this.validDependentOptions();
    if (!validOptions.includes(dependent)) {
      throw new ArgumentError(
        `The :dependent option must be one of [${validOptions.map((option) => `:${option}`).join(", ")}], but is :${dependent}`,
      );
    }
  }

  /** @internal */
  protected static addDestroyCallbacks(
    model: AbstractModel,
    reflection: AssociationReflection,
  ): void {
    if (reflection.isDeprecated()) {
      model.beforeDestroy((o: AssociationInstanceHost) =>
        o.reportDeprecatedAssociation(reflection, {
          context: ":dependent has a side effect here",
        }),
      );
    }

    model.beforeDestroy((o: any) => o.association(reflection.name).handleDependency());
  }

  /** @internal */
  protected static addAfterCommitJobsCallback(model: AbstractModel, dependent: string): void {
    if (dependent === "destroyAsync") {
      const mixin: object = model.generatedAssociationMethods();

      if (!rbModMethodDefined(mixin, "_afterCommitJobs")) {
        model.afterCommit(function (this: any) {
          for (const [jobClass, jobArguments] of this._afterCommitJobs) {
            jobClass.performLater(jobArguments);
          }
        });

        rbModDefineMethod(mixin, "_afterCommitJobs", {
          get(this: any) {
            return (
              rbObjIvarGet(this, "@_after_commit_jobs") ??
              rbObjIvarSet(this, "@_after_commit_jobs", [])
            );
          },
        });
      }
    }
  }
}

Builder.Association = Association;

declare module "../../base.js" {
  interface Base {
    /** @internal */
    _afterCommitJobs: Array<[unknown, Record<string, unknown>]>;
  }
}
