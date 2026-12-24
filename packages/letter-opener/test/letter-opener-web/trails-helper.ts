import { Logger } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";

Trails.env = "test";
Trails.logger = new Logger(null);
await import("@blazetrails/actionpack/testing");
await import("./dummy/config/environment.js");
