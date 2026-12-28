import { constSet } from "@blazetrails/ruby-compat/include";
import { DevServer } from "./deploy/dev-server.js";
import { File } from "./deploy/file.js";
import { EmberCli } from "./ember-cli.js";

constSet(EmberCli, "Deploy", { name: "EmberCli::Deploy", DevServer, File });

export { DevServer, File };
