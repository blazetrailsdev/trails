import type { PermittedAttributes } from "@blazetrails/activemodel";
import type { Base } from "../base.js";
import { Association } from "./association.js";
import { exceptBang, IsolatedExecutionState, kernelArray } from "@blazetrails/activesupport";
import { rbModName } from "@blazetrails/ruby-compat/object";
import { StrictLoadingViolationError } from "../errors.js";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { RecordInvalid } from "../validations.js";
import { assertAssignedSynchronously, awaitingAssignment } from "@blazetrails/activemodel";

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
    assertAssignedSynchronously(this.replace(record, false), `${this.reflection.name}=`);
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
      this.raiseIfRenderingView();
      const reloaded = this.reload();
      if (reloaded instanceof Promise) return reloaded.then(() => this.target);
    }
    return this.target;
  }

  /**
   * @internal
   * @noRailsEquivalent CONVERGEABLE views-assert-singular-associations-loaded
   */
  private raiseIfRenderingView(): void {
    const template = IsolatedExecutionState.get<string>("action_view_rendering_template");
    if (template == null || !(this.isStaleTarget() || this.isFindTarget())) return;
    const owner = rbModName(this.owner.constructor) ?? "record";
    const name = this.reflection.name;
    throw new StrictLoadingViolationError(
      `${owner}#${name} is not loaded, and ${template} cannot wait for it. ` +
        `Load it in the controller before rendering: add .includes("${name}") to the ` +
        `query that loads the ${owner}, or await record.${name} in the action.`,
    );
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
