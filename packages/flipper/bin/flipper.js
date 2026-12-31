#!/usr/bin/env node
import { ARGV, exit } from "@blazetrails/ruby-compat/process-adapter";
import { CLI } from "../dist/cli.js";

await CLI.run(ARGV);
exit();
