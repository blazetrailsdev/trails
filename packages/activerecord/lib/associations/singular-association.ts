import type { PermittedAttributes } from "@blazetrails/activemodel";
import type { Base } from "../base.js";
import { Association } from "./association.js";
import { exceptBang, kernelArray } from "@blazetrails/activesupport";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { RecordInvalid } from "../validations.js";
import { assignSynchronously, awaitingAssignment } from "@blazetrails/activemodel";

declare const preload: unique symbol;

export interface AssociationNotLoaded<T, Hint extends string> extends Promise<T> {
  readonly [preload]?: string;
}

export type Preloaded<T, K extends keyof T> = T & {
  [P in K]: Exclude<T[P], AssociationNotLoaded<unknown, string>>;
};

type IsUnion<T, U = T> = T extends unknown ? ([U] extends [T] ? false : true) : never;

type RequiredKeys<T> = keyof {
  [K in keyof T as object extends Pick<T, K> ? never : K]: T[K];
};

type PreloadedNames<A extends readonly unknown[]> = number extends A["length"]
  ? never
  : {
      [I in keyof A]: IsUnion<A[I]> extends false
        ? A[I] extends string
          ? A[I]
          : A[I] extends readonly unknown[]
            ? PreloadedNames<A[I]>
            : A[I] extends object
              ? RequiredKeys<A[I]>
              : never
        : never;
    }[number];

type NotLoadedKeys<T, K> = K extends keyof T
  ? [Extract<T[K], AssociationNotLoaded<unknown, string>>] extends [never]
    ? never
    : K
  : never;

type NestedSpecs<A extends readonly unknown[], K> = number extends A["length"]
  ? never
  : {
      [I in keyof A]: IsUnion<A[I]> extends false
        ? A[I] extends string
          ? never
          : A[I] extends readonly unknown[]
            ? NestedSpecs<A[I], K>
            : A[I] extends object
              ? K extends RequiredKeys<A[I]>
                ? [A[I][K]]
                : never
              : never
        : never;
    }[number];

type NestedKeys<A extends readonly unknown[], K> = K extends unknown
  ? [NestedSpecs<A, K>] extends [never]
    ? never
    : K
  : never;

type PreloadedReader<R, S> = R extends unknown
  ? (S extends readonly unknown[] ? (record: PreloadedBy<R, S>) => void : never) extends (
      record: infer P,
    ) => void
    ? P
    : never
  : never;

type PreloadedNested<T, A extends readonly unknown[], K extends keyof T> = [K] extends [never]
  ? unknown
  : {
      [P in K]: PreloadedReader<
        Exclude<T[P], AssociationNotLoaded<unknown, string>>,
        NestedSpecs<A, P>
      >;
    };

type PreloadedKeys<T, A extends readonly unknown[], K extends keyof T> = [K] extends [never]
  ? T
  : Preloaded<T, K> & PreloadedNested<T, A, NestedKeys<A, K> & K>;

export type PreloadedBy<T, A extends readonly unknown[]> = PreloadedKeys<
  T,
  [...A],
  NotLoadedKeys<T, PreloadedNames<[...A]>>
>;

export class SingularAssociation extends Association<Base> {
  override reset(): void {
    super.reset();
    this._target = null;
  }

  writer(record: Base | null): Base | null | Promise<Base | null> {
    return this.replace(record);
  }

  /** @noRailsEquivalent CONVERGEABLE base-constructor-assigns-associations-through-writer */
  syncWrite(record: Base | null): void {
    assignSynchronously(this.owner, `${this.reflection.name}=`, () => this.replace(record, false));
  }

  /**
   * @inventedArm if — CONVERGEABLE has-one-replace-sync-arm-skips-load-and-remove-target
   * @inventedArm loadDisplacedForBuild — CONVERGEABLE has-one-replace-sync-arm-skips-load-and-remove-target
   * @inventedArm detachDisplacedOnBuild — CONVERGEABLE has-one-replace-sync-arm-skips-load-and-remove-target
   */
  build(
    attributes?: Record<string, unknown> | PermittedAttributes,
    block?: (record: Base) => void,
  ): Base | null | Promise<Base | null> {
    const record = this.buildRecord(attributes, block);
    const setNewRecord = (): Base | null | Promise<Base | null> => {
      const removal = this.detachDisplacedOnBuild(record);
      if (removal) {
        return removal.then(async () => {
          if (record) await this.setNewRecord(record);
          return record;
        });
      }
      const assigned = record ? this.setNewRecord(record) : undefined;
      if (assigned instanceof Promise) return assigned.then(() => record);
      return record;
    };
    const load = this.loadDisplacedForBuild();
    if (load) return load.then(setNewRecord);
    return setNewRecord();
  }

  /** @internal */
  protected loadDisplacedForBuild(): Promise<unknown> | null {
    return null;
  }

  /** @internal */
  protected detachDisplacedOnBuild(_record: Base | null): Promise<void> | null {
    return null;
  }

  async forceReloadReader(): Promise<Base | null> {
    await this.reload(true);
    return this.target;
  }

  /** @inventedArm if — CONVERGEABLE singular-association-reader-and-reload-promise-or-value-arms */
  get reader(): Base | null | Promise<Base | null> {
    this.ensureKlassExistsBang();
    if (!this.isLoaded() || this.isStaleTarget()) {
      const reloaded = this.reload();
      if (reloaded instanceof Promise) return reloaded.then(() => this.target);
    }
    return this.target;
  }

  /** @internal */
  override scopeForCreate(): Record<string, unknown> {
    return exceptBang(super.scopeForCreate(), ...kernelArray(this.klass.primaryKey));
  }

  protected override findTarget({ async = false }: { async?: boolean } = {}): Promise<Base | null> {
    if (this.disableJoins) {
      if (async) {
        return this.scope()
          .loadAsync()
          .then((records: Base[]) => records[0] ?? null);
      } else {
        return this.scope().first();
      }
    } else {
      return (super.findTarget({ async }) as Promise<Base[]>).then((records) => records[0] ?? null);
    }
  }

  /** @inventedArm detachDisplacedOnBuild — CONVERGEABLE has-one-replace-sync-arm-skips-load-and-remove-target */
  protected override async _createRecord(
    attributes?: Record<string, unknown> | PermittedAttributes,
    raiseError = false,
    block?: (record: Base) => void | Promise<void>,
  ): Promise<Base | null> {
    await this.klass.ensureSchemaLoaded();
    const record = (await awaitingAssignment((attributes ??= {}), block, (block) =>
      this.buildRecord(attributes, block),
    ))!;
    const saved = await record.save();
    await this.detachDisplacedOnBuild(record);
    await this.setNewRecord(record);
    if (!saved && raiseError) {
      throw new RecordInvalid(record);
    }
    return record;
  }

  protected replace(record: Base | null, ..._rest: unknown[]): Base | null | Promise<Base | null> {
    // @nie disposition=keep-as-strategy-hook rails=activerecord/lib/active_record/associations/singular_association.rb:57
    throw new NotImplementedError("Subclasses must implement a replace(record) method");
  }

  protected setNewRecord(record: Base): Base | null | Promise<Base | null> {
    return this.replace(record);
  }
}
