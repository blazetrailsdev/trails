import { ActionController } from "@blazetrails/actionpack";
import { constSet } from "@blazetrails/ruby-compat/include";
import { constGet } from "@blazetrails/ruby-compat/variable";

export class BaseController extends ActionController.Base {}
constSet(constGet(Object, "Admin") as { name: string }, "BaseController", BaseController);
