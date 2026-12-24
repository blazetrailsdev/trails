import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { ApplicationRecord } from "./application-record.js";
import { isPostgres } from "../../config/database.js";
import "../versions/jsonb-version.js";

export class Vegetable extends ApplicationRecord {
  declare color: string | null;
  declare mass: number | null;
  declare name: string | null;
  declare supplier: string | null;

  static {
    constSet(TopLevel, "Vegetable", this);
    this.hasPaperTrail({
      versions: { className: isPostgres() ? "JsonbVersion" : "PaperTrail::Version" },
      on: ["create", "update"],
    });
    this.encrypts("supplier");
  }
}
