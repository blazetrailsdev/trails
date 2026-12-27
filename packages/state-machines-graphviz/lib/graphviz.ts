import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { constSet } from "@blazetrails/ruby-compat/include";
import { rbFRequireFile } from "@blazetrails/ruby-compat/load";
import { strip } from "@blazetrails/ruby-compat/string/method-table";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { StateMachines, type MachineClass } from "@blazetrails/state-machines/namespaces";
import { Renderer, type DrawMachineOptions } from "./graphviz/renderer.js";
import "./tasks/trailtie.js";

export const Graphviz = {
  name: "StateMachines::Graphviz",

  async draw(
    classNames: string | null,
    options: DrawMachineOptions & { file?: string | null } = {},
  ): Promise<void> {
    const names = stringSplit(classNames ?? "", ",")
      .map((it) => strip(it))
      .filter((it) => it !== "");
    if (names.length === 0) throw new ArgumentError("At least one class must be specified");

    options = { ...options };
    const files = options.file ?? "";
    delete options.file;
    for (const file of stringSplit(files, ",")) await rbFRequireFile(strip(file));

    for (const className of names) {
      for (const machine of (constGet(Object, className) as MachineClass).stateMachines.values()) {
        await Renderer.drawMachine(machine, options);
      }
    }
  },
};
constSet(StateMachines, "Graphviz", Graphviz);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Graphviz, null, "StateMachines::Graphviz"]]);
