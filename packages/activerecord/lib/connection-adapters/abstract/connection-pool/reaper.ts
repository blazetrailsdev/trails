import { selectBang } from "@blazetrails/activesupport";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { Thread, rbFSleep } from "@blazetrails/ruby-compat/thread";

export interface ReapablePool {
  reap(): Promise<void>;
  flush(): Promise<void>;
  isDiscarded(): boolean;
}

export class Reaper {
  private _pool: ReapablePool;
  private _frequency: number;

  get pool(): ReapablePool {
    return this._pool;
  }

  get frequency(): number {
    return this._frequency;
  }

  constructor(pool: ReapablePool, frequency: number) {
    this._pool = pool;
    this._frequency = frequency;
  }

  private static mutex = new Mutex();
  private static pools = new Map<number, WeakRef<ReapablePool>[]>();
  private static threads = new Map<number, Thread>();

  static registerPool(
    pool: ReapablePool,
    frequency: number,
  ): WeakRef<ReapablePool>[] | Promise<WeakRef<ReapablePool>[]> {
    return Reaper.mutex.synchronize(() => {
      if (!Reaper.threads.get(frequency)?.isAlive()) {
        Reaper.threads.set(frequency, Reaper.spawnThread(frequency));
      }
      if (!Reaper.pools.has(frequency)) Reaper.pools.set(frequency, []);
      const pools = Reaper.pools.get(frequency)!;
      pools.push(new WeakRef(pool));
      return pools;
    });
  }

  private static spawnThread(frequency: number): Thread {
    return new Thread(frequency, async (t: number) => {
      Thread.current().threadVariableSet("fork_safe", true);
      Thread.current().name = "AR Pool Reaper";
      /** @inventedArm holdsProcess — PERMANENT */
      Thread.current().holdsProcess = false;
      let running = true;
      while (running) {
        await rbFSleep(t);
        await Reaper.mutex.synchronize(async () => {
          selectBang(Reaper.pools.get(frequency)!, (ref) => {
            const pool = ref.deref();
            return pool !== undefined && !pool.isDiscarded();
          });

          for (const p of Reaper.pools.get(frequency)!) {
            const pool = p.deref();
            if (pool === undefined) continue;
            await pool.reap();
            await pool.flush();
          }

          if (Reaper.pools.get(frequency)!.length === 0) {
            Reaper.pools.delete(frequency);
            Reaper.threads.delete(frequency);
            running = false;
          }
        });
      }
    });
  }

  /** @inventedArm if — PERMANENT */
  run(): WeakRef<ReapablePool>[] | Thread<Promise<WeakRef<ReapablePool>[]>> | undefined {
    if (!(this.frequency && this.frequency > 0)) return;
    const pools = Reaper.registerPool(this.pool, this.frequency);
    if (pools instanceof Promise) return new Thread(() => pools);
    return pools;
  }
}
