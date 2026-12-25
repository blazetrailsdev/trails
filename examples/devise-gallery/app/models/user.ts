import { ApplicationRecord } from "./application-record.ts";

export class User extends ApplicationRecord {
  declare static devise: (...modules: string[]) => void;

  static {
    this.devise("databaseAuthenticatable", "registerable", "validatable");
  }
}
