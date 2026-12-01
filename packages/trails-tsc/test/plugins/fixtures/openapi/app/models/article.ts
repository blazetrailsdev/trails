import type { ApplicationRecord } from "./application-record.js";
import type { Author } from "./author.js";

export interface Article extends ApplicationRecord {
  id: number;
  title: string;
  body: string;
  author: Promise<Author | null>;
}
