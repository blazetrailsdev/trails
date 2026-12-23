import "../../actionview/test/support/setup-compile-template.js";
import "@blazetrails/activesupport/testing/autorun";
import { Conversion, Naming } from "@blazetrails/activemodel";
import { extend, include } from "@blazetrails/activesupport";
import { MemoryStore } from "@blazetrails/activesupport";
import { setCollectionCache } from "@blazetrails/actionview/renderer/partial-renderer/collection-caching";
import { Struct } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";
import "../lib/jbuilder.js";
import { Railtie } from "../lib/railtie.js";

Trails.cache = new MemoryStore();

setCollectionCache(Trails.cache);

export class Post extends Struct.new("id", "title", "body", "authorName") {
  cacheKey(): string {
    return `post-${this.id}`;
  }
}

export class Racer extends Struct.new("id", "name") {}
extend(Racer, Naming);
include(Racer, Conversion);

for (const initializer of Railtie.instance().initializers) await initializer.run();
