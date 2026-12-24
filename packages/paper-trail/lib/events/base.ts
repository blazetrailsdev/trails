import { isPresent } from "@blazetrails/activesupport";
import type { HashWithIndifferentAccess } from "@blazetrails/activesupport";
import { deleteIf, except, keys } from "@blazetrails/ruby-compat/hash";
import { format } from "@blazetrails/ruby-compat/kernel-format";
import {
  isPlainHash,
  rbFSend,
  rbModName,
  rbObjAsString,
  rbObjRespondTo,
  rbProcCall,
  rtest,
  toSym,
} from "@blazetrails/ruby-compat/object";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { ObjectAttribute } from "../attribute-serializers/object-attribute.js";
import { ObjectChangesAttribute } from "../attribute-serializers/object-changes-attribute.js";
import { InvalidOption } from "../errors.js";
import type { PaperTrailRecord } from "../model-config.js";
import { PaperTrail } from "../namespaces.js";

/** @noRailsEquivalent PERMANENT */
export type Data = Record<string, unknown>;

/** @noRailsEquivalent PERMANENT */
export type Changes = Record<string, unknown> | HashWithIndifferentAccess;

export class Base {
  static readonly E_FORBIDDEN_METADATA_KEY =
    "Forbidden metadata key: %s. As of PT 14, the following metadata keys are forbidden: %s";
  static readonly FORBIDDEN_METADATA_KEYS: readonly string[] = Object.freeze([
    ":created_at",
    ":id",
    ":item_id",
    ":item_subtype",
    ":item_type",
    ":updated_at",
  ]);

  protected readonly _record: PaperTrailRecord;
  protected readonly _inAfterCallback: boolean;
  private _changedInLatestVersion?: string[];
  private _changesInLatestVersion?: Changes;
  private _notablyChanged?: string[];

  constructor(record: PaperTrailRecord, inAfterCallback: boolean) {
    this._record = record;
    this._inAfterCallback = inAfterCallback;
  }

  async isChangedNotably(): Promise<boolean> {
    if (await this.isIgnoredAttrHasChanged()) {
      const timestamps = this._record.constructor
        .timestampAttributesForUpdateInModel()
        .map(rbObjAsString);
      return (await this.notablyChanged()).some((attr) => !timestamps.includes(attr));
    } else {
      return (await this.notablyChanged()).length > 0;
    }
  }

  /** @internal */
  protected assertMetadatumKeyIsPermitted(key: string): void {
    if (!Base.FORBIDDEN_METADATA_KEYS.includes(toSym(key))) return;
    throw new InvalidOption(
      format(Base.E_FORBIDDEN_METADATA_KEY, key, Base.FORBIDDEN_METADATA_KEYS),
    );
  }

  /** @internal */
  protected isAttributeChangedInLatestVersion(attrName: string): boolean {
    if (this._inAfterCallback) {
      return !!this._record.isSavedChangeToAttribute(rbObjAsString(attrName));
    } else {
      return !!this._record.attributeChanged(rbObjAsString(attrName));
    }
  }

  /** @internal */
  protected nonskippedAttributesBeforeChange(isTouch: boolean): Record<string, unknown> {
    const recordAttributes = except(
      this._record.attributes,
      ...(this._record.paperTrailOptions.skip as string[]),
    );
    for (const k of Object.keys(recordAttributes)) {
      if (this._record.constructor.columnNames().includes(k)) {
        recordAttributes[k] = this.attributeInPreviousVersion(k, isTouch);
      }
    }
    return recordAttributes;
  }

  /** @internal */
  protected attributeInPreviousVersion(attrName: string, isTouch: boolean): unknown {
    if (this._inAfterCallback && !isTouch) {
      return this._record.attributeBeforeLastSave(rbObjAsString(attrName));
    } else {
      return this._record.attributeInDatabase(rbObjAsString(attrName));
    }
  }

  /** @internal */
  protected async calculatedIgnoredArray(): Promise<string[]> {
    const ignore = [...(this._record.paperTrailOptions.ignore as unknown[])];
    for (const obj of ignore) {
      if (!isPlainHash(obj)) continue;
      for (const [attr, condition] of Object.entries(obj as object)) {
        if (rbObjRespondTo(condition, "call") && rtest(await rbProcCall(condition, this._record))) {
          ignore.push(attr);
        }
      }
    }
    return ignore.filter((obj) => !isPlainHash(obj)) as string[];
  }

  /** @internal */
  protected async changedAndNotIgnored(): Promise<string[]> {
    const skip = this._record.paperTrailOptions.skip as string[];
    const ignored = await this.calculatedIgnoredArray();
    return this.changedInLatestVersion().filter(
      (attr) => !ignored.includes(attr) && !skip.includes(attr),
    );
  }

  /** @internal */
  protected changedInLatestVersion(): string[] {
    return (this._changedInLatestVersion ??= keys(this.changesInLatestVersion()));
  }

  /** @internal */
  protected changesInLatestVersion(): Changes {
    return (this._changesInLatestVersion ??= this.loadChangesInLatestVersion());
  }

  /** @internal */
  protected async evaluateOnly(): Promise<string[]> {
    const only = [...(this._record.paperTrailOptions.only as unknown[])];
    for (const obj of only) {
      if (!isPlainHash(obj)) continue;
      for (const [attr, condition] of Object.entries(obj as object)) {
        if (rbObjRespondTo(condition, "call") && rtest(await rbProcCall(condition, this._record))) {
          only.push(attr);
        }
      }
    }
    return only.filter((obj) => !isPlainHash(obj)) as string[];
  }

  /** @internal */
  protected async isIgnoredAttrHasChanged(): Promise<boolean> {
    const ignored = [
      ...(await this.calculatedIgnoredArray()),
      ...(this._record.paperTrailOptions.skip as string[]),
    ];
    return (
      ignored.length > 0 && this.changedInLatestVersion().some((attr) => ignored.includes(attr))
    );
  }

  /** @internal */
  protected loadChangesInLatestVersion(): Changes {
    if (this._inAfterCallback) {
      return this._record.savedChanges as unknown as Changes;
    } else {
      return this._record.changes as Changes;
    }
  }

  /** @internal */
  protected mergeItemSubtypeInto(data: Data): void {
    if (
      Object.hasOwn(this._record.constructor.paperTrail.versionClass.columnsHash(), "item_subtype")
    ) {
      Object.assign(data, { item_subtype: rbModName(this._record.constructor) });
    }
  }

  /** @internal */
  protected async mergeMetadataInto(data: Data): Promise<Data> {
    await this.mergeMetadataFromModelInto(data);
    return this.mergeMetadataFromControllerInto(data);
  }

  /** @internal */
  protected mergeMetadataFromControllerInto(data: Data): Data {
    const metadata = PaperTrail.request().controllerInfo ?? {};
    for (const k of Object.keys(metadata)) this.assertMetadatumKeyIsPermitted(k);
    return { ...data, ...metadata };
  }

  /** @internal */
  protected async mergeMetadataFromModelInto(data: Data): Promise<void> {
    for (const [k, v] of Object.entries(this._record.paperTrailOptions.meta!)) {
      this.assertMetadatumKeyIsPermitted(k);
      data[k] = await this.modelMetadatum(v, data.event as string);
    }
  }

  /** @internal */
  protected modelMetadatum(value: unknown, event: string): unknown {
    if (rbObjRespondTo(value, "call")) {
      return rbProcCall(value, this._record);
    } else if (isSymbol(value) && rbObjRespondTo(this._record, symbolToS(value))) {
      return this.metadatumFromModelMethod(event, value);
    } else {
      return value;
    }
  }

  /** @internal */
  protected metadatumFromModelMethod(event: string, method: string): unknown {
    method = symbolToS(method);
    if (
      event !== "create" &&
      this._record.hasAttribute(method) &&
      this.isAttributeChangedInLatestVersion(method)
    ) {
      return this.attributeInPreviousVersion(method, false);
    } else {
      return rbFSend(this._record, method);
    }
  }

  /** @internal */
  protected async notableChanges(): Promise<Changes> {
    const notablyChanged = await this.notablyChanged();
    return deleteIf(
      this.changesInLatestVersion() as Record<string, unknown>,
      (k) => !notablyChanged.includes(k),
    );
  }

  /** @internal */
  protected async notablyChanged(): Promise<string[]> {
    if (this._notablyChanged === undefined) {
      const only = await this.evaluateOnly();
      const cani = await this.changedAndNotIgnored();
      this._notablyChanged = isPresent(only) ? cani.filter((attr) => only.includes(attr)) : cani;
    }
    return this._notablyChanged;
  }

  /**
   * @internal
   * @missingRailsName class — PERMANENT
   */
  protected objectAttrsForPaperTrail(isTouch: boolean): Record<string, unknown> {
    const attrs = this.nonskippedAttributesBeforeChange(isTouch);
    new ObjectAttribute(this._record.constructor).serialize(attrs);
    return attrs;
  }

  /** @internal */
  protected prepareObjectChanges(changes: Changes): unknown {
    changes = this.serializeObjectChanges(changes);
    return this.recordableObjectChanges(changes);
  }

  /** @internal */
  protected recordableObjectChanges(changes: unknown): unknown {
    if (rbObjRespondTo(PaperTrail.config().objectChangesAdapter, "diff")) {
      changes = (
        PaperTrail.config().objectChangesAdapter as { diff(changes: unknown): unknown }
      ).diff(isPlainHash(changes) ? changes : (changes as HashWithIndifferentAccess).toHash());
    }

    if (this._record.constructor.paperTrail.versionClass.isObjectChangesColIsJson()) {
      return changes;
    } else {
      return PaperTrail.serializer.dump(changes);
    }
  }

  /** @internal */
  protected isRecordObjectChanges(): boolean {
    return this._record.constructor.paperTrail.versionClass
      .columnNames()
      .includes("object_changes");
  }

  /** @internal */
  protected isRecordObject(): boolean {
    return this._record.constructor.paperTrail.versionClass.columnNames().includes("object");
  }

  /** @internal */
  protected recordableObject(isTouch: boolean): unknown {
    if (this._record.constructor.paperTrail.versionClass.isObjectColIsJson()) {
      return this.objectAttrsForPaperTrail(isTouch);
    } else {
      return PaperTrail.serializer.dump(this.objectAttrsForPaperTrail(isTouch));
    }
  }

  /**
   * @internal
   * @missingRailsName class — PERMANENT
   */
  protected serializeObjectChanges(changes: Changes): Changes {
    new ObjectChangesAttribute(this._record.constructor).serialize(changes);
    return changes;
  }
}
