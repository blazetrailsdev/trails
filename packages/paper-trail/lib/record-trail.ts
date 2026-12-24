import { isBlank } from "@blazetrails/activesupport";
import type { Base } from "@blazetrails/activerecord";
import {
  rbFSend,
  rbModName,
  rbObjAsString,
  rbObjRespondTo,
  rbProcCall,
  rtest,
} from "@blazetrails/ruby-compat/object";
import { Create } from "./events/create.js";
import { Destroy } from "./events/destroy.js";
import { Update } from "./events/update.js";
import type { Data } from "./events/base.js";
import type { PaperTrailRecord } from "./model-config.js";
import { PaperTrail } from "./namespaces.js";
import type { VersionsProxy } from "./has-paper-trail.js";
import type { ReifyOptions } from "./reifier.js";
import type { VersionRecord } from "./version-concern.js";

type UpdateOptions = { force: boolean; inAfterCallback: boolean; isTouch: boolean };

type SaveOptions = NonNullable<Parameters<Base["save"]>[0]>;

export class RecordTrail {
  private readonly _record: PaperTrailRecord;

  constructor(record: Base) {
    this._record = record as PaperTrailRecord;
  }

  clearRolledBackVersions(): void {
    this.versions().reset() as unknown;
  }

  clearVersionInstance(): void {
    rbFSend(this._record, `${this._record.constructor.versionAssociationName}=`, null);
  }

  isLive(): boolean {
    return this.sourceVersion() == null;
  }

  async nextVersion(): Promise<Base | null> {
    try {
      const subsequentVersion = await this.sourceVersion()!.next();
      return subsequentVersion
        ? await subsequentVersion.reify()
        : ((await this._record.constructor.find(this._record.id)) as Base);
    } catch {
      return null;
    }
  }

  async originator(): Promise<string | null> {
    return (
      (this.sourceVersion() ?? ((await this.versions().last()) as VersionRecord | null))
        ?.whodunnit ?? null
    );
  }

  async previousVersion(): Promise<Base | null> {
    const sourceVersion = this.sourceVersion();
    const version = sourceVersion
      ? await sourceVersion.previous()
      : ((await this.versions().last()) as VersionRecord | null);
    return (await version?.reify()) ?? null;
  }

  /** @inventedArm loadSchema — PERMANENT */
  async recordCreate(): Promise<VersionRecord | undefined> {
    if (!this.isEnabled()) return;

    await this._record.constructor.paperTrail.versionClass.loadSchema();
    const version = await this.buildVersionOnCreate({ inAfterCallback: true });
    try {
      await version.saveBang();
      this.versions().reset() as unknown;
    } catch (e) {
      this.handleVersionErrors(e, version, "create");
    }
    return version;
  }

  /** @inventedArm loadSchema — PERMANENT */
  async recordDestroy(recordingOrder: "before" | "after"): Promise<VersionRecord | undefined> {
    if (!(this.isEnabled() && !this._record.isNewRecord())) return;
    await this._record.constructor.paperTrail.versionClass.loadSchema();
    const inAfterCallback = recordingOrder === "after";
    const event = new Destroy(this._record, inAfterCallback);

    const data = { ...(await event.data()), ...this.dataForDestroy() };

    const version = new this._record.constructor.paperTrail.versionClass(data);
    try {
      await version.saveBang();
      this.assignAndResetVersionAssociation(version);
      return version;
    } catch (e) {
      this.handleVersionErrors(e, version, "destroy");
    }
  }

  /** @inventedArm loadSchema — PERMANENT */
  async recordUpdate({
    force,
    inAfterCallback,
    isTouch,
  }: UpdateOptions): Promise<VersionRecord | undefined> {
    if (!this.isEnabled()) return;

    await this._record.constructor.paperTrail.versionClass.loadSchema();
    const version = await this.buildVersionOnUpdate({ force, inAfterCallback, isTouch });
    if (!version) return;

    try {
      await version.saveBang();
      this.versions().reset() as unknown;
      return version;
    } catch (e) {
      this.handleVersionErrors(e, version, "update");
    }
  }

  resetTimestampAttrsForUpdateIfNeeded(): void {
    if (this.isLive()) return;
    for (const column of this._record.constructor.timestampAttributesForUpdateInModel()) {
      this._record.restoreAttributeBang(column);
    }
  }

  async isSaveVersion(): Promise<boolean> {
    const ifCondition = this._record.paperTrailOptions.if;
    const unlessCondition = this._record.paperTrailOptions.unless;
    return (
      (isBlank(ifCondition) || rtest(await ifCondition!(this._record))) &&
      !rtest(
        rbObjRespondTo(unlessCondition, "call")
          ? await rbProcCall(unlessCondition, this._record)
          : null,
      )
    );
  }

  sourceVersion(): VersionRecord | null {
    return this.version();
  }

  async saveWithVersion({
    inAfterCallback = false,
    ...options
  }: SaveOptions & { inAfterCallback?: boolean } = {}): Promise<VersionRecord | undefined> {
    await PaperTrail.request({ enabled: false }, () => this._record.save(options));
    return this.recordUpdate({ force: true, inAfterCallback, isTouch: false });
  }

  updateColumn(name: string, value: unknown): Promise<VersionRecord | undefined> {
    return this.updateColumns({ [name]: value });
  }

  async updateColumns(attributes: Record<string, unknown>): Promise<VersionRecord | undefined> {
    const changes: Data = {};
    for (const [k, v] of Object.entries(attributes)) {
      changes[k] = [this._record.get(k), v];
    }
    await this._record.updateColumns(attributes);
    return this.recordUpdateColumns(changes);
  }

  async versionAt(timestamp: unknown, reifyOptions: ReifyOptions = {}): Promise<Base | null> {
    const v = await this.versions().subsequent(timestamp, true).first();
    if (v) return v.reify(reifyOptions);
    return this._record.isDestroyed() ? null : this._record;
  }

  async versionsBetween(startTime: unknown, endTime: unknown): Promise<(Base | null)[]> {
    const versions = await (
      rbFSend(this, this._record.constructor.versionsAssociationName) as VersionsProxy
    )
      .between(startTime, endTime)
      .toArray();
    const records: (Base | null)[] = [];
    for (const version of versions) records.push(await this.versionAt(version.created_at));
    return records;
  }

  /** @internal */
  private assignAndResetVersionAssociation(version: VersionRecord): void {
    rbFSend(this._record, `${this._record.constructor.versionAssociationName}=`, version);
    (
      rbFSend(this._record, this._record.constructor.versionsAssociationName) as VersionsProxy
    ).reset() as unknown;
  }

  /** @internal */
  private async buildVersionOnCreate({
    inAfterCallback,
  }: {
    inAfterCallback: boolean;
  }): Promise<VersionRecord> {
    const event = new Create(this._record, inAfterCallback);

    const data = Object.assign(await event.data(), this.dataForCreate());

    return new this._record.constructor.paperTrail.versionClass(data);
  }

  /** @internal */
  private async buildVersionOnUpdate({
    force,
    inAfterCallback,
    isTouch,
  }: UpdateOptions): Promise<VersionRecord | undefined> {
    const event = new Update(this._record, inAfterCallback, isTouch, null);
    if (!(force || (await event.isChangedNotably()))) return;
    const data = await event.data();

    if (
      rbObjRespondTo(this._record, "updated_at") &&
      this._record.paperTrailOptions.synchronizeVersionCreationTimestamp !== false
    ) {
      data.created_at = (this._record as PaperTrailRecord & { updated_at: unknown }).updated_at;
    }

    Object.assign(data, this.dataForUpdate());

    return new this._record.constructor.paperTrail.versionClass(data);
  }

  /** @internal */
  protected dataForCreate(): Data {
    return {};
  }

  /** @internal */
  protected dataForDestroy(): Data {
    return {};
  }

  /** @internal */
  protected dataForUpdate(): Data {
    return {};
  }

  /** @internal */
  protected dataForUpdateColumns(): Data {
    return {};
  }

  /**
   * @internal
   * @missingRailsName class — PERMANENT
   */
  private isEnabled(): boolean {
    return (
      PaperTrail.isEnabled() &&
      PaperTrail.request().isEnabled() &&
      PaperTrail.request().isEnabledForModel(this._record.constructor)
    );
  }

  /** @internal */
  private logVersionErrors(version: VersionRecord, action: string): void {
    version.logger?.warn(
      `Unable to create version for ${action} of ${rbModName(this._record.constructor)}` +
        `#${rbObjAsString(this._record.id)}: ` +
        version.errors.fullMessages.join(", "),
    );
  }

  /** @internal */
  private handleVersionErrors(e: unknown, version: VersionRecord, action: string): void {
    switch (PaperTrail.config().versionErrorBehavior) {
      case "legacy":
        if (action === "create") {
          throw e;
        } else {
          this.logVersionErrors(version, action);
        }
        break;
      case "log":
        this.logVersionErrors(version, action);
        break;
      case "exception":
        throw e;
      case "silent":
        break;
    }
  }

  /**
   * @internal
   * @inventedArm loadSchema — PERMANENT
   */
  private async recordUpdateColumns(changes: Data): Promise<VersionRecord | undefined> {
    if (!this.isEnabled()) return;
    await this._record.constructor.paperTrail.versionClass.loadSchema();
    const data = await new Update(this._record, false, false, changes).data();
    Object.assign(data, this.dataForUpdateColumns());

    const versionsAssoc = rbFSend(
      this._record,
      this._record.constructor.versionsAssociationName,
    ) as VersionsProxy;
    const version = versionsAssoc.new(data) as VersionRecord;
    try {
      await version.saveBang();
      return version;
    } catch (e) {
      this.handleVersionErrors(e, version, "update");
    }
  }

  /** @internal */
  private version(): VersionRecord | null {
    return rbFSend(
      this._record,
      this._record.constructor.versionAssociationName,
    ) as VersionRecord | null;
  }

  /** @internal */
  private versions(): VersionsProxy {
    return rbFSend(this._record, this._record.constructor.versionsAssociationName) as VersionsProxy;
  }
}
