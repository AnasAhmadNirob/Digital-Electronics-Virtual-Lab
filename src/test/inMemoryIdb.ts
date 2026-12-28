/**
 * Minimal, strictly typed, zero-dependency in-memory IDBFactory for deterministic unit testing
 * of IndexedDB initialization, upgrades, transactions, CRUD, and fault injection.
 */

export interface FakeIdbOptions {
  failNextPutWith?: DOMException | null;
  failNextTxWith?: DOMException | null;
}

interface FakeStoreState {
  keyPath: string;
  records: Map<IDBValidKey, unknown>;
  indexes: string[];
}

interface FakeDbState {
  name: string;
  version: number;
  stores: Map<string, FakeStoreState>;
}

function cloneStructured<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

function makeRequest<T>(): {
  req: IDBRequest<T>;
  succeed: (value: T) => void;
  fail: (err: DOMException) => void;
} {
  const reqObj = {
    result: undefined as unknown as T,
    error: null as DOMException | null,
    readyState: "pending" as IDBRequestReadyState,
    onsuccess: null as ((ev: Event) => unknown) | null,
    onerror: null as ((ev: Event) => unknown) | null,
  };
  return {
    req: reqObj as unknown as IDBRequest<T>,
    succeed: (value: T) => {
      reqObj.result = value;
      reqObj.readyState = "done";
      reqObj.onsuccess?.(new Event("success"));
    },
    fail: (err: DOMException) => {
      reqObj.error = err;
      reqObj.readyState = "done";
      reqObj.onerror?.(new Event("error"));
    },
  };
}

export function createInMemoryIndexedDb(options: FakeIdbOptions = {}): {
  factory: IDBFactory;
  options: FakeIdbOptions;
  databases: Map<string, FakeDbState>;
} {
  const databases = new Map<string, FakeDbState>();

  const makeDatabaseHandle = (dbState: FakeDbState): IDBDatabase => {
    const dbHandle = {
      name: dbState.name,
      version: dbState.version,
      onversionchange: null as ((ev: Event) => unknown) | null,
      get objectStoreNames(): DOMStringList {
        const list = [...dbState.stores.keys()];
        return {
          length: list.length,
          contains: (name: string) => dbState.stores.has(name),
          item: (index: number) => list[index] ?? null,
          [Symbol.iterator]: function* () {
            yield* list;
          },
        } as unknown as DOMStringList;
      },
      createObjectStore: (name: string, opts?: IDBObjectStoreParameters): IDBObjectStore => {
        const storeState: FakeStoreState = {
          keyPath: typeof opts?.keyPath === "string" ? opts.keyPath : "id",
          records: new Map(),
          indexes: [],
        };
        dbState.stores.set(name, storeState);
        return {
          createIndex: (idxName: string) => {
            storeState.indexes.push(idxName);
            return {} as IDBIndex;
          },
        } as unknown as IDBObjectStore;
      },
      close: () => undefined,
      transaction: (storeNames: string | string[], _mode?: IDBTransactionMode): IDBTransaction => {
        const allowed = new Set(Array.isArray(storeNames) ? storeNames : [storeNames]);
        const txError = options.failNextTxWith ?? null;
        if (txError) options.failNextTxWith = null;

        let aborted = false;
        let completed = false;
        let pendingOps = 0;
        let commitQueued = false;

        const maybeCommit = () => {
          if (pendingOps > 0 || completed || aborted || commitQueued) return;
          commitQueued = true;
          queueMicrotask(() => {
            commitQueued = false;
            if (pendingOps > 0 || completed || aborted) return;
            if (txError) {
              aborted = true;
              txObj.error = txError;
              txObj.onabort?.(new Event("abort"));
              return;
            }
            completed = true;
            txObj.oncomplete?.(new Event("complete"));
          });
        };

        const txObj = {
          error: null as DOMException | null,
          oncomplete: null as ((ev: Event) => unknown) | null,
          onabort: null as ((ev: Event) => unknown) | null,
          onerror: null as ((ev: Event) => unknown) | null,
          objectStore: (name: string): IDBObjectStore => {
            if (!allowed.has(name)) {
              throw new DOMException(`Store ${name} not in transaction.`, "NotFoundError");
            }
            const storeState = dbState.stores.get(name);
            if (!storeState) {
              throw new DOMException(`Store ${name} not found.`, "NotFoundError");
            }

            return {
              get: (key: IDBValidKey) => {
                const handle = makeRequest<unknown>();
                pendingOps += 1;
                queueMicrotask(() => {
                  const found = storeState.records.get(key);
                  handle.succeed(found !== undefined ? cloneStructured(found) : undefined);
                  pendingOps -= 1;
                  maybeCommit();
                });
                return handle.req;
              },
              getAll: () => {
                const handle = makeRequest<unknown[]>();
                pendingOps += 1;
                queueMicrotask(() => {
                  const list = [...storeState.records.values()].map((r) => cloneStructured(r));
                  handle.succeed(list);
                  pendingOps -= 1;
                  maybeCommit();
                });
                return handle.req;
              },
              put: (value: unknown) => {
                const handle = makeRequest<IDBValidKey>();
                const putErr = options.failNextPutWith ?? null;
                if (putErr) options.failNextPutWith = null;
                pendingOps += 1;
                queueMicrotask(() => {
                  if (putErr) {
                    aborted = true;
                    txObj.error = putErr;
                    handle.fail(putErr);
                    txObj.onerror?.(new Event("error"));
                    pendingOps -= 1;
                    return;
                  }
                  const key = (value as Record<string, IDBValidKey>)[storeState.keyPath];
                  storeState.records.set(key, cloneStructured(value));
                  handle.succeed(key);
                  pendingOps -= 1;
                  maybeCommit();
                });
                return handle.req;
              },
              delete: (key: IDBValidKey) => {
                const handle = makeRequest<undefined>();
                pendingOps += 1;
                queueMicrotask(() => {
                  storeState.records.delete(key);
                  handle.succeed(undefined);
                  pendingOps -= 1;
                  maybeCommit();
                });
                return handle.req;
              },
            } as unknown as IDBObjectStore;
          },
        };

        return txObj as unknown as IDBTransaction;
      },
    };

    return dbHandle as unknown as IDBDatabase;
  };

  const factory = {
    open: (name: string, version = 1): IDBOpenDBRequest => {
      const openReq = {
        result: undefined as unknown as IDBDatabase,
        error: null as DOMException | null,
        onupgradeneeded: null as ((ev: IDBVersionChangeEvent) => unknown) | null,
        onsuccess: null as ((ev: Event) => unknown) | null,
        onerror: null as ((ev: Event) => unknown) | null,
        onblocked: null as ((ev: Event) => unknown) | null,
      };

      queueMicrotask(() => {
        let state = databases.get(name);
        const oldVersion = state?.version ?? 0;
        if (!state) {
          state = { name, version, stores: new Map() };
          databases.set(name, state);
        }
        const handle = makeDatabaseHandle(state);
        openReq.result = handle;
        if (oldVersion < version) {
          state.version = version;
          openReq.onupgradeneeded?.({
            oldVersion,
            newVersion: version,
          } as unknown as IDBVersionChangeEvent);
        }
        openReq.onsuccess?.(new Event("success"));
      });

      return openReq as unknown as IDBOpenDBRequest;
    },
  };

  return {
    factory: factory as unknown as IDBFactory,
    options,
    databases,
  };
}
