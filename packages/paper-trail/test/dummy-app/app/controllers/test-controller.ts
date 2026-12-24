import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel, rbObjId } from "@blazetrails/ruby-compat/object";
import { Thread } from "@blazetrails/ruby-compat/thread";
import { ApplicationController } from "./application-controller.js";

export class TestController extends ApplicationController {
  static {
    constSet(TopLevel, "TestController", this);
  }

  userForPaperTrail(): unknown {
    return rbObjId(Thread.current());
  }
}
