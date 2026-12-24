import { Base, gemVersion } from "@blazetrails/activerecord";
import { include } from "@blazetrails/ruby-compat/include";
import { PaperTrail } from "../paper-trail.js";
import { Model } from "../has-paper-trail.js";
import "../reifier.js";
import "./active-record/models/paper-trail/version.js";

PaperTrail.Compatibility.checkActiverecord(gemVersion());

include(Base, Model);
