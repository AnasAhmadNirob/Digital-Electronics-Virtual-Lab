import type { PersistenceErrorCode } from "../types";
import {
  PROJECT_DB_NAME,
  PROJECT_DB_VERSION,
  runDatabaseMigrations,
} from "./migrations";

export function classifyStorageError(err: unknown): {
  code: PersistenceErrorCode;
  message: string;
} {
  if (err instanceof DOMException || (typeof err === "object" && err !== null && "name" in err)) {
    const name = String((err as { name: unknown }).name);
    const rawMsg =
      "message" in err && typeof (err as { message: unknown }).message === "string"
        ? (err as { message: string }).message
        : "";
    if (name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED") {
      return {
        code: "QUOTA_EXCEEDED",
        message: "Browser storage quota exceeded. Export JSON backups or delete unused projects.",
      };
    }
    if (name === "SecurityError" || name === "InvalidStateError") {
      return {
        code: "UNAVAILABLE",
        message: rawMsg || "IndexedDB storage is unavailable in this browser context.",
      };
    }
    return {
      code: "TX_FAILED",
      message: rawMsg || `IndexedDB transaction failed (${name}).`,
    };
  }
  return {
    code: "TX_FAILED",
    message: err instanceof Error ? err.message : "IndexedDB storage error occurred.",
  };
}

/** Resolve IndexedDB factory safely (handles SSR, disabled storage, and injected test factories). */
export function resolveIndexedDb(injected?: IDBFactory | null): IDBFactory | null {
  if (injected !== undefined) return injected;
  try {
    if (typeof globalThis === "undefined") return null;
    return globalThis.indexedDB ?? null;
  } catch {
    return null;
  }
}

/** Open and migrate the DEVL IndexedDB database safely. */
export function openProjectDatabase(
  injectedFactory?: IDBFactory | null,
  dbName: string = PROJECT_DB_NAME,
): Promise<IDBDatabase> {
  const factory = resolveIndexedDb(injectedFactory);
  if (!factory) {
    return Promise.reject(
      new DOMException("IndexedDB is not available in this environment.", "InvalidStateError"),
    );
  }

  return new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = factory.open(dbName, PROJECT_DB_VERSION);
    } catch (err) {
      reject(err);
      return;
    }

    request.onupgradeneeded = (event) => {
      try {
        runDatabaseMigrations(request.result, event.oldVersion, event.newVersion);
      } catch (err) {
        reject(err);
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
      };
      resolve(db);
    };

    request.onerror = () => {
      reject(request.error ?? new DOMException("Failed to open IndexedDB database.", "UnknownError"));
    };

    request.onblocked = () => {
      reject(
        new DOMException(
          "Database upgrade blocked by another open DEVL tab. Close other tabs and retry.",
          "AbortError",
        ),
      );
    };
  });
}

export function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed."));
  });
}

export function waitForTransaction(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () =>
      reject(tx.error ?? new DOMException("IndexedDB transaction aborted.", "AbortError"));
    tx.onerror = () =>
      reject(tx.error ?? new DOMException("IndexedDB transaction failed.", "UnknownError"));
  });
}
