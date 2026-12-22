import { ActionMailer } from "@blazetrails/actionmailer";
import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";

export class ApplicationMailer extends ActionMailer.Base {}

constSet(TopLevel, "ApplicationMailer", ApplicationMailer);
