import type { SerializedJson } from "../../../../../../../activemodel/lib/serialization.js";
import type { Float } from "@blazetrails/ruby-compat/numeric";
import type { ApplicationRecord } from "../models/application-record.js";
import type { Article } from "../models/article.js";

declare const listed: SerializedJson<Article, { only: ["id", "title"] }, ApplicationRecord>[];
declare const shown: SerializedJson<
  Article,
  { only: ["title"]; include: ["author"] },
  ApplicationRecord
>;
interface Rating {
  score: Float | null;
}

declare const rating: Rating;
declare const rated: SerializedJson<Rating, { only: ["score"] }>;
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

  repeated(cached: boolean): void {
    if (cached) return this.render({ json: { state: "ok", at: 1 } });
    return this.render({ json: { at: 2, state: "ok" } });
  }

  rated(): void {
    this.render({ json: rated });
    this.render({ json: { score: rating.score }, status: 201 });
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

  plain(): void {
    this.present(updated);
  }

  present(body: typeof updated): void {
    this.render({ json: body });
  }

  recursive(): void {
    this.repeat(updated, 1);
  }

  repeat<T>(body: T, times: number): void {
    if (times > 0) this.repeat(body, times - 1);
    this.render({ json: body });
  }

  mutual(): void {
    this.ping(updated, 1);
  }

  ping<T>(body: T, times: number): void {
    if (times > 0) this.pong(body, times - 1);
    this.render({ json: body });
  }

  pong<U>(body: U, times: number): void {
    if (times > 0) this.ping(body, times - 1);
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
