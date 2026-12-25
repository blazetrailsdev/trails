import { classModule, include } from "@blazetrails/ruby-compat/include";
import { Base } from "@blazetrails/state-machines/integrations/base";

export class EventOnFailureIntegration {
  static readonly [classModule] = true;
  invalidate(object: any, _attribute: any, message: any, values: any = []) {
    return (object.errors ??= []).push((this as any).generateMessage(message, values));
  }
  reset(object: any) {
    return (object.errors = []);
  }
}
include(EventOnFailureIntegration, Base);
