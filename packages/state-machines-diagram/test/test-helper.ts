import type {} from "@blazetrails/vitest-matchers";
import { Machine } from "@blazetrails/state-machines/machine";
import "./models/phoenix.js";

Machine.ignoreMethodConflicts = true;
