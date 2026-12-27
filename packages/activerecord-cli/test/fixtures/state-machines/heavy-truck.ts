import { Truck as Lorry } from "./truck.js";

export default class HeavyTruck extends Lorry {
  axles(): number {
    return 3;
  }
}
