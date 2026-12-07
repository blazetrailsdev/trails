import { isPresent } from "@blazetrails/activesupport";
import { constSet, TopLevel } from "@blazetrails/ruby-compat";
import { Person } from "../models/person.js";
import { ApplicationController } from "./application-controller.js";

export class PeopleController extends ApplicationController {
  declare people: ReturnType<typeof Person.all>;

  async index(): Promise<void> {
    this.people = Person.all();

    if (isPresent(this.params.get("filter"))) {
      this.people = this.people.where("name LIKE ?", `%${this.params.get("filter")}%`);
    }

    await this.render({ layout: false });
  }
}
constSet(TopLevel, "PeopleController", PeopleController);
