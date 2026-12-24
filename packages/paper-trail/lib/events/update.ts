import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import type { PaperTrailRecord } from "../model-config.js";
import { PaperTrail } from "../namespaces.js";
import { Base, type Changes, type Data } from "./base.js";

export class Update extends Base {
  private readonly _isTouch: boolean;
  private readonly _forceChanges: Changes | null;

  constructor(
    record: PaperTrailRecord,
    inAfterCallback: boolean,
    isTouch: boolean,
    forceChanges: Changes | null,
  ) {
    super(record, inAfterCallback);
    this._isTouch = isTouch;
    this._forceChanges = forceChanges;
  }

  async data(): Promise<Data> {
    const data: Data = {
      item: this._record,
      event: this._record.paperTrailEvent ?? "update",
      whodunnit: await PaperTrail.request().whodunnit,
    };
    if (this.isRecordObject()) {
      data.object = this.recordableObject(this._isTouch);
    }
    await this.mergeObjectChangesInto(data);
    this.mergeItemSubtypeInto(data);
    return this.mergeMetadataInto(data);
  }

  override async isChangedNotably(): Promise<boolean> {
    if (this._isTouch && isEmpty(this.changesInLatestVersion())) {
      return true;
    } else {
      return super.isChangedNotably();
    }
  }

  /** @internal */
  private async mergeObjectChangesInto(data: Data): Promise<void> {
    if (this.isRecordObjectChanges()) {
      const changes = this._forceChanges == null ? await this.notableChanges() : this._forceChanges;
      data.object_changes = this.prepareObjectChanges(changes);
    }
  }

  /** @internal */
  protected override isRecordObjectChanges(): boolean {
    return !this._isTouch && super.isRecordObjectChanges();
  }
}
