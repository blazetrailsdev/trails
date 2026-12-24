import { rbModName } from "@blazetrails/ruby-compat/object";
import { PaperTrail } from "../namespaces.js";
import { Base, type Changes, type Data } from "./base.js";

export class Destroy extends Base {
  async data(): Promise<Data> {
    const data: Data = {
      item_id: this._record.id,
      item_type: rbModName(this._record.constructor.baseClass),
      event: this._record.paperTrailEvent ?? "destroy",
      whodunnit: await PaperTrail.request().whodunnit,
    };
    if (this.isRecordObject()) {
      data.object = this.recordableObject(false);
    }
    if (this.isRecordObjectChanges()) {
      data.object_changes = this.prepareObjectChanges(await this.notableChanges());
    }
    this.mergeItemSubtypeInto(data);
    return this.mergeMetadataInto(data);
  }

  /** @internal */
  protected override changesInLatestVersion(): Changes {
    return Object.fromEntries(
      Object.entries(this._record.attributes).map(([key, value]) => [key, [value, null]]),
    );
  }
}
