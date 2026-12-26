import { ActionController } from "@blazetrails/actionpack";
import { Application, Trails } from "@blazetrails/trailties";
import "@blazetrails/trailties/trailties/action-controller";
import "@blazetrails/trailties/trailties/action-view";
import "@blazetrails/trailties/trailties/active-record";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import "../../lib/engine.js";

export class KaminariTestApp extends Application {
  static {
    Application.register(this, import.meta.dirname);

    this.config.loadDefaults(`${Trails.RAILS_VERSION.MAJOR}.${Trails.RAILS_VERSION.MINOR}`);
    this.config.secretKeyBase = "3b7cd727ee24e8444053437c36cc66c4";
    this.config.sessionStore(":cookie_store", { key: "_myapp_session" });
    this.config.activeSupport.deprecation = "log";
    this.config.eagerLoad = false;
    this.config.setRoot(import.meta.dirname);
    this.config.activeRecord.belongsToRequiredByDefault = false;
  }
}
Trails.backtraceCleaner.removeSilencersBang();
await Trails.application!.initializeBang();

Trails.application!.routes().draw(function () {
  this.resources("users", () => {
    this.get("index_text", { action: "indexText", on: "collection" });
  });
  this.resources("addresses", () => {
    this.get("page/:page", { action: "index", on: "collection" });
  });
});

const { Address, User } = await import("./active-record/models.js");

export class ApplicationController extends ActionController.Base {}
export class UsersController extends ApplicationController {
  declare users: unknown;

  async index(): Promise<void> {
    this.users = User.page(this.params.get("page"));
    await this.render({
      inline: `
<%= (await this.users.map((user) => user.name)).join("\\n") %>
<%= linkToPreviousPage(this.users, "previous page", { class: "prev" }) %>
<%= linkToNextPage(this.users, "next page", { class: "next" }) %>
<%= paginate(this.users) %>
<div class="info"><%= pageEntriesInfo(this.users) %></div>
`,
    });
  }

  indexText(): void {
    this.users = User.page(this.params.get("page"));
  }
}

export class AddressesController extends ApplicationController {
  declare addresses: unknown;

  async index(): Promise<void> {
    this.addresses = Address.page(this.params.get("page"));
    await this.render({
      inline: `
  <%= (await this.addresses.map((address) => address.street)).join("\\n") %>
  <%= paginate(this.addresses) %>
`,
    });
  }
}

constSet(TopLevel, "ApplicationController", ApplicationController);
constSet(TopLevel, "UsersController", UsersController);
constSet(TopLevel, "AddressesController", AddressesController);
constSet(TopLevel, "ApplicationHelper", {});
