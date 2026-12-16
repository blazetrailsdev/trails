import { Nodes } from "../namespaces.js";
import { include } from "@blazetrails/activesupport";
import { constSet } from "@blazetrails/ruby-compat/include";
import { Binary } from "./binary.js";
import { WindowPredications, type WindowPredicationsModule } from "../window-predications.js";
import { AliasPredication, type AliasPredicationModule } from "../alias-predication.js";

export class Filter extends Binary {}

export interface Filter extends WindowPredicationsModule, AliasPredicationModule {}

include(Filter, WindowPredications);
include(Filter, AliasPredication);

constSet(Nodes, "Filter", Filter);
