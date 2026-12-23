import { afterEach, beforeAll } from "vitest";
import { Dotenv } from "../dotenv.js";

beforeAll(() => {
  Dotenv.save();
});

afterEach(() => {
  Dotenv.restore();
});
