import { ActionController } from "@blazetrails/actionpack";
import { Reader } from "../models/reader.ts";
import { Shelving } from "../models/shelving.ts";

export class ApplicationController extends ActionController.Base {
  static {
    this.beforeAction(":_setCurrentReader");
  }

  declare currentReader: Reader | null;
  declare allReaders: Reader[];
  declare shelves: typeof Shelving.SHELVES;

  private async _setCurrentReader(): Promise<void> {
    const id = await this.session.get("reader_id");
    this.currentReader = id == null ? null : await Reader.findBy({ id });
    this.shelves = Shelving.SHELVES;
    this.allReaders = await Reader.order("name").toArray();
  }
}
