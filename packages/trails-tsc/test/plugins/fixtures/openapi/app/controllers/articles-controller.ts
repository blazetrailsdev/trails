import type { SerializedJson } from "../../../../../../../activemodel/lib/serialization.js";
import type { ApplicationRecord } from "../models/application-record.js";
import type { Article } from "../models/article.js";

declare const listed: SerializedJson<Article, { only: ["id", "title"] }, ApplicationRecord>[];
declare const shown: SerializedJson<
  Article,
  { only: ["title"]; include: ["author"] },
  ApplicationRecord
>;
declare const updated: SerializedJson<Article, { only: ["id", "title"] }, ApplicationRecord>;

export class ArticlesController {
  declare render: <J>(options: { json?: J; status?: string | number }) => void;

  index(): void {
    this.render({ json: listed });
  }

  show(): void {
    this.render({ json: shown });
  }

  update(): void {
    this.render({ json: updated });
  }

  generic(): void {
    const respond = <T>(body: T): void => this.render({ json: body });
    respond(updated);
    respond(listed);
  }

  helper(): void {
    this.respond(updated);
    this.respond(listed);
  }

  chained(): void {
    this.relay(shown);
  }

  relay<U>(body: U): void {
    this.respond(body);
  }

  respond<T>(body: T): void {
    this.render({ json: body });
  }

  anonymous(): void {
    this.render({
      json: new (class {
        id = 1;
        title = "anonymous";
      })(),
    });
  }
}
