import { Model } from "../../../../../../../activemodel/lib/model.js";

export class Metadata extends Model {
  declare private _title?: string | null;

  get title(): string | null {
    return this._title ?? null;
  }

  set title(value: string | null) {
    this._title = value;
  }
}

export class Opengraph extends Metadata {
  asJson(): { title: string | null } {
    return { title: this.title };
  }
}

export class Opaque extends Model {
  asJson(): unknown {
    return {};
  }
}
