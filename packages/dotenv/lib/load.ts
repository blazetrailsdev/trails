import { Dotenv } from "./index.js";

if (Dotenv.Trails !== undefined) Dotenv.Trails.load();
else Dotenv.load();
