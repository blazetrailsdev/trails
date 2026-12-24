#!/usr/bin/env node
import { basename } from "node:path";
import { CLI } from "../dist/cli.js";

await new CLI(basename(import.meta.filename, ".js"), process.argv.slice(2)).run();
