import { OmniAuth } from "@blazetrails/omniauth";
import { constSet, include } from "@blazetrails/ruby-compat/include";

export class Facebook {}
include(Facebook, OmniAuth.Strategy);
constSet(OmniAuth.Strategies, "Facebook", Facebook);
