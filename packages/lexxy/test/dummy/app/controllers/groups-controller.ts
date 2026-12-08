import { constSet, eachSlice, TopLevel } from "@blazetrails/ruby-compat";
import { Person } from "../models/person.js";
import { ApplicationController } from "./application-controller.js";

export class GroupsController extends ApplicationController {
  declare groups: Iterable<Person[]>;

  async index(): Promise<void> {
    this.groups = eachSlice(await Person.all().toArray(), 5);

    await this.render({ layout: false });
  }
}
constSet(TopLevel, "GroupsController", GroupsController);
