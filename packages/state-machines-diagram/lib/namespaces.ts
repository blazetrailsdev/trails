import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { StateMachines } from "@blazetrails/state-machines";

export const Diagram = { name: "StateMachines::Diagram" };
export const Diagrams = { name: "Diagrams", Elements: { name: "Diagrams::Elements" } };

constSet(StateMachines, "Diagram", Diagram);
constSet(TopLevel, "Diagrams", Diagrams);
