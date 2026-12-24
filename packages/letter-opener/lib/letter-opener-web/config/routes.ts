import type { Mapper } from "@blazetrails/actionpack";
import { Engine } from "../engine.js";

Engine.instance()
  .routes()
  .draw(function (this: Mapper) {
    this.get("/", { to: "letters#index", as: "letters" });
    this.post("clear", { to: "letters#clear", as: "clear_letters" });
    this.get(":id(/:style)", { to: "letters#show", as: "letter" });
    this.post(":id/delete", { to: "letters#destroy", as: "delete_letter" });
    this.get(":id/attachments/:file", {
      to: "letters#attachment",
      constraints: { file: /[^/]+/ },
    });
  });
