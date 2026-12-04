declare const Jbuilder: { keyFormat(...args: unknown[]): void };
Jbuilder.keyFormat("upcase");
Jbuilder.keyFormat({ camelize: "lower" });
