import { ActionController } from "@blazetrails/actionpack";
import { Reader } from "../models/reader.ts";
import { Shelving } from "../models/shelving.ts";

export class ApplicationController extends ActionController.Base {
  static {
    this.beforeAction(":_setCurrentReader");
  }

  declare currentReader: Reader | null;
  declare allReaders: Reader[];
  declare rootPath: () => string;
  declare shelves: typeof Shelving.SHELF_NAMES;

  private async _requireReader(): Promise<void> {
    if (this.currentReader != null) return;
    await this.redirectBackOrTo(this.rootPath(), {
      notice: "Choose who you are reading as first.",
      status: ":see_other",
    });
  }

  private async _setCurrentReader(): Promise<void> {
    const id = await this.session.get("reader_id");
    this.currentReader = id == null ? null : await Reader.findBy({ id });
    this.shelves = Shelving.SHELF_NAMES;
    this.allReaders = await Reader.order("name").toArray();
  }
}
