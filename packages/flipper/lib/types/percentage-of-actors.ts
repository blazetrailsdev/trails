import { Percentage } from "./percentage.js";

export class PercentageOfActors extends Percentage {}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => PercentageOfActors, null, "Flipper::Types::PercentageOfActors"]]);
