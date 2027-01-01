import { UnlocksController as DeviseUnlocksController } from "@blazetrails/devise/app/controllers/devise/unlocks-controller.js";

/** Gives this account type an address of its own, since a wrong answer leads back to `new` of the same controller. */
export class UnlocksController extends DeviseUnlocksController {}
