import { rejectBang, selectBang } from "@blazetrails/ruby-compat/array";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { Thread, rbFSleep } from "@blazetrails/ruby-compat/thread";

export interface ReapablePool {
  reap(): Promise<void>;
  flush(): Promise<void>;
  isDiscarded(): boolean;
  isMaintainable(): boolean | Promise<boolean>;
  reaperLock<T>(block: () => T | Promise<T>): T | Promise<T>;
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
  private static _pools = new Map<number, WeakRef<ReapablePool>[]>();
  private static threads = new Map<number, Thread>();

  static registerPool(
    pool: ReapablePool,
    frequency: number,
  ): WeakRef<ReapablePool>[] | Promise<WeakRef<ReapablePool>[]> {
    return Reaper.mutex.synchronize(() => {
      if (!Reaper.threads.get(frequency)?.isAlive()) {
        Reaper.threads.set(frequency, Reaper.spawnThread(frequency));
      }
      if (!Reaper._pools.has(frequency)) Reaper._pools.set(frequency, []);
      const pools = Reaper._pools.get(frequency)!;
      pools.push(new WeakRef(pool));
      return pools;
    });
  }

  static discardPool(pool: ReapablePool): void | Promise<void> {
    return Reaper.mutex.synchronize(async () => {
      for (const [frequency, refs] of Reaper._pools) {
        rejectBang(refs, (ref) => {
          const p = ref.deref();
          return p === undefined || p === pool;
        });

        if (refs.length === 0) {
          Reaper._pools.delete(frequency);
          const t = Reaper.threads.get(frequency);
          Reaper.threads.delete(frequency);
          if (t) {
            t.kill();
            await t.join();
          }
        }
      }
    });
  }

  static async pools(refs: WeakRef<ReapablePool>[] | null = null): Promise<ReapablePool[]> {
    refs ??= await Reaper.mutex.synchronize(() => [...Reaper._pools.values()].flat(1));

    const pools: ReapablePool[] = [];
    for (const ref of refs) {
      const pool = ref.deref();
      if (pool !== undefined) pools.push(pool);
    }
    const maintainable: ReapablePool[] = [];
    for (const pool of pools) if (await pool.isMaintainable()) maintainable.push(pool);
    return maintainable;
  }

  /**
   * @missingRailsCall prepopulate — CONVERGEABLE reaper-pool-maintenance-calls
   * @missingRailsCall retire_old_connections — CONVERGEABLE reaper-pool-maintenance-calls
   * @missingRailsCall keep_alive — CONVERGEABLE reaper-pool-maintenance-calls
   * @missingRailsCall preconnect — CONVERGEABLE reaper-pool-maintenance-calls
   */
  private static spawnThread(frequency: number): Thread {
    return new Thread(frequency, async (t: number) => {
      Thread.current().threadVariableSet("fork_safe", true);
      Thread.current().name = "AR Pool Reaper";
      Thread.current().holdsProcess = false;
      let running = true;
      while (running) {
        await rbFSleep(t);
        let refs: WeakRef<ReapablePool>[] = [];

        await Reaper.mutex.synchronize(() => {
          refs = Reaper._pools.get(frequency)!;

          selectBang(refs, (ref) => {
            const pool = ref.deref();
            return pool !== undefined && !pool.isDiscarded();
          });

          if (refs.length === 0) {
            Reaper._pools.delete(frequency);
            Reaper.threads.delete(frequency);
            running = false;
          }
        });

        if (running) {
          for (const pool of await Reaper.pools(refs)) {
            await pool.reaperLock(async () => {
              await pool.reap();
              await pool.flush();
            });
          }
        }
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
