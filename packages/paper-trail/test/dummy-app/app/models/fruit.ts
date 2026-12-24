import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";
import { isPostgres } from "../../config/database.js";
import "../versions/json-version.js";

export class Fruit extends ApplicationRecord {
  declare color: string | null;
  declare mass: number | null;
  declare name: string | null;
  declare supplier: string | null;

  static {
    constSet(TopLevel, "Fruit", this);
    if (isPostgres()) this.hasPaperTrail({ versions: { className: "JsonVersion" } });
    this.encrypts("supplier");
  }
}
