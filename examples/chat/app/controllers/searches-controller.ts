import type { Relation } from "@blazetrails/activerecord";
import { isPresent } from "@blazetrails/activesupport";
import { ApplicationController } from "./application-controller.ts";
import { Current } from "../models/current.ts";
import { Message } from "../models/message.ts";
import type { Room } from "../models/room.ts";
import type { Search } from "../models/search.ts";

export class SearchesController extends ApplicationController {
  /** @internal */
  declare protected query: string | null | undefined;
  declare messages: Message[];
  declare recentSearches: Relation<Search>;
  declare returnToRoom: Room | null;

  static {
    this.beforeAction(":setMessages");
  }

  async index(): Promise<void> {
    if (isPresent(this._query())) this.query = this._query();
    this.recentSearches = (
      Current.user!.searches as unknown as { ordered(): Relation<Search> }
    ).ordered();
    this.returnToRoom = await this.lastRoomVisited();
  }

  async create(): Promise<void> {
    await (Current.user!.searches as unknown as typeof Search).record(this._query()!);
    await this.redirectTo(this.searchesUrl({ q: this._query() }));
  }

  async clear(): Promise<void> {
    await Current.user!.searches.destroyAll();
    await this.redirectTo(this.searchesUrl());
  }

  private async setMessages(): Promise<void> {
    if (isPresent(this._query())) {
      this.messages = await Message.searchReachable.call(
        Message as never,
        Current.user!,
        this._query()!,
      );
    } else {
      this.messages = await Message.none();
    }
  }

  /** @missingRailsName query — PERMANENT */
  private _query(): string | null {
    return (
      (this.params.get("q") as string | null)?.replace(/[^\p{L}\p{M}\p{Nd}\p{Pc}]/gu, " ") ?? null
    );
  }
}
