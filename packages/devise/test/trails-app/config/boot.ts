import { Trails } from "@blazetrails/trailties";
import { Devise } from "../../../lib/index.js";

export const DEVISE_ORM: string = "active_record";

export const Test = Devise.Test as typeof Devise.Test & {
  isRails71AndUp(): boolean;
  isRails70AndUp(): boolean;
  isRails70(): boolean;
};

Test.isRails71AndUp = function (): boolean {
  return !Test.isRails70() && Trails.VERSION.MAJOR >= 7;
};

Test.isRails70AndUp = function (): boolean {
  return Trails.VERSION.MAJOR >= 7;
};

Test.isRails70 = function (): boolean {
  return Trails.version().startsWith("7.0");
};
