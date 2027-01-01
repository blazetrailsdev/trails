import { rbModName } from "@blazetrails/ruby-compat/object";
import { expect, it } from "vitest";
import { ActiveRecord } from "../../../lib/adapters/active-record.js";
import { Http } from "../../../lib/adapters/http.js";
import { PStore } from "../../../lib/adapters/pstore.js";
import { Redis } from "../../../lib/adapters/redis.js";

it("names each adapter that attaches itself under Flipper::Adapters", () => {
  expect([ActiveRecord, Http, PStore, Redis].map((adapter) => rbModName(adapter))).toEqual([
    "Flipper::Adapters::ActiveRecord",
    "Flipper::Adapters::Http",
    "Flipper::Adapters::PStore",
    "Flipper::Adapters::Redis",
  ]);
});
