import type {} from "@blazetrails/vitest-matchers";
import { beforeEach } from "vitest";
import { Integrations } from "@blazetrails/state-machines";

beforeEach(() => {
  Integrations.reset();
});
