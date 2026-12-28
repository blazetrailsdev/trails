import { afterEach, vi } from "vitest";
import { Trails } from "@blazetrails/trailties";

Trails.env = "test";
await import("@blazetrails/actionpack/testing");
await import("./dummy/config/environment.js");
Trails.application!.reloadRoutesUnlessLoaded();

afterEach(() => {
  vi.restoreAllMocks();
});
