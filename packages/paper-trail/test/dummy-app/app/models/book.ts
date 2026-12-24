import { constSet } from "@blazetrails/ruby-compat/include";
import type { CollectionProxy } from "@blazetrails/activerecord";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Authorship } from "./authorship.js";
import type { Editorship } from "./editorship.js";
import type { Editor } from "./editor.js";
import type { Person } from "./person.js";
import { ApplicationRecord } from "./application-record.js";

export class Book extends ApplicationRecord {
  declare title: string | null;
  declare authorships: CollectionProxy<Authorship>;
  declare authors: CollectionProxy<Person>;
  declare editorships: CollectionProxy<Editorship>;
  declare editors: CollectionProxy<Editor>;

  static {
    constSet(TopLevel, "Book", this);
    this.hasMany("authorships", { dependent: "destroy" });
    this.hasMany("authors", { through: "authorships" });
    this.hasMany("editorships", { dependent: "destroy" });
    this.hasMany("editors", { through: "editorships" });
    this.hasPaperTrail();
  }
}
