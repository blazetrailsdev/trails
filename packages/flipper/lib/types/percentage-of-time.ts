import { Percentage } from "./percentage.js";

export class PercentageOfTime extends Percentage {}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => PercentageOfTime, null, "Flipper::Types::PercentageOfTime"]]);
