import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { PaperTrail } from "../namespaces.js";
import { Base, type Data } from "./base.js";

export class Create extends Base {
  async data(): Promise<Data> {
    const data: Data = {
      item: this._record,
      event: this._record.paperTrailEvent ?? "create",
      whodunnit: await PaperTrail.request().whodunnit,
    };
    if (rbObjRespondTo(this._record, "updated_at")) {
      data.created_at = (this._record as typeof this._record & { updated_at: unknown }).updated_at;
    }
    if (this.isRecordObjectChanges() && (await this.isChangedNotably())) {
      const changes = await this.notableChanges();
      data.object_changes = this.prepareObjectChanges(changes);
    }
    this.mergeItemSubtypeInto(data);
    return this.mergeMetadataInto(data);
  }
}
