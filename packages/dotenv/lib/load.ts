import { Dotenv } from "./dotenv.js";

if (Dotenv.Trails !== undefined) Dotenv.Trails.load();
else Dotenv.load();
