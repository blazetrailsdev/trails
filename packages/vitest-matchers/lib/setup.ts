import { expect } from "vitest";
import "./index.js";
import { matchers } from "./index.js";

expect.extend(matchers);
