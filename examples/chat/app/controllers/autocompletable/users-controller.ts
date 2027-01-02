import type { Page } from "@blazetrails/geared-pagination";
import { presence, isPresent, stripThenable } from "@blazetrails/activesupport";
import type { Relation } from "@blazetrails/activerecord";
import { ApplicationController } from "../application-controller.ts";
import { Current } from "../../models/current.ts";
import { User } from "../../models/user.ts";

type Scope = Omit<Relation<User>, "then">;

export class UsersController extends ApplicationController {
  declare page: { records(): Relation<User> } & Page;

  async index(): Promise<void> {
    this.setPageAndExtractPortionFrom(
      (await this.findAutocompletableUsers()).withAttachedAvatar().ordered(),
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
      string | null;
  }

  private async usersScope(): Promise<Scope> {
    return stripThenable(
      (isPresent(this.params.get("room_id"))
        ? (await Current.user!.rooms.find(this.params.get("room_id"))).users
        : User.all()) as Relation<User>,
    );
  }
}
