import type { Mapper } from "@blazetrails/actionpack";
import { Engine } from "@blazetrails/letter-opener/letter-opener-web";
import { Trails } from "@blazetrails/trailties";

Trails.application!.routes().draw(function (this: Mapper) {
  this.mount(Engine as never, undefined, { at: "/letter_opener_web" });
});
