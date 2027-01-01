import type { RackApp } from "@blazetrails/rack";

let arrived = 0;
let meet!: () => void;
const met = new Promise<void>((resolve) => (meet = resolve));

export const Rendezvous: RackApp = async () => {
  arrived += 1;
  if (arrived === 20) meet();
  await met;
  return [200, {}, ["met"]];
};
