import type { Page } from "@blazetrails/geared-pagination";
import { presence, isPresent, stripThenable } from "@blazetrails/activesupport";
import { Controller as GearedPagination } from "@blazetrails/geared-pagination";
import { ApplicationController } from "../application-controller.ts";
import { Current } from "../../models/current.ts";
import { User, type UserRelation } from "../../models/user.ts";

type Scope = Omit<UserRelation, "then">;

export class UsersController extends ApplicationController {
  declare page: Page;

  async index(): Promise<void> {
    GearedPagination.setPageAndExtractPortionFrom.call(
      this,
      ((await this.findAutocompletableUsers()) as Scope & { withAttachedAvatar(): UserRelation })
        .withAttachedAvatar()
        .ordered(),
      { perPage: 20 },
    );

    await this.respondTo((format) => {
      format.html(() => this.render({ layout: false }));
      format.json();
    });
  }

  private async findAutocompletableUsers(): Promise<Scope> {
    if (isPresent(this.query())) {
      return stripThenable((await this.usersScope()).active().filteredBy(this.query()!));
    } else {
      return stripThenable((await this.usersScope()).active());
    }
  }

  private query(): string | null {
    return (presence(this.params.get("filter")) ?? presence(this.params.get("query"))) as
      | string
      | null;
  }

  private async usersScope(): Promise<Scope> {
    return stripThenable(
      (isPresent(this.params.get("room_id"))
        ? (await Current.user!.rooms.find(this.params.get("room_id"))).users
        : User.all()) as unknown as UserRelation,
    );
  }
}
