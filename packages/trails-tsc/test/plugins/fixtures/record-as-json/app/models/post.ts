import { ApplicationRecord } from "./application-record.js";

export class Post extends ApplicationRecord {
  declare title: string;
  declare body: string | null;
}
