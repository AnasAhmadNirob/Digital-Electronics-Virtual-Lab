export const PROJECT_DB_NAME = "devl_projects_db";
export const PROJECT_DB_VERSION = 1;

export const STORE_META = "projects_meta";
export const STORE_DATA = "projects_data";
export const STORE_APP_STATE = "app_state";

/**
 * Idempotent IndexedDB schema migration hook.
 * Separates lightweight project metadata (`projects_meta`) from full circuit payloads (`projects_data`).
 */
export function runDatabaseMigrations(
  db: IDBDatabase,
  oldVersion: number,
  _newVersion: number | null,
): void {
  if (oldVersion < 1) {
    if (!db.objectStoreNames.contains(STORE_META)) {
      const metaStore = db.createObjectStore(STORE_META, { keyPath: "id" });
      metaStore.createIndex("by_updated_at", "updatedAt", { unique: false });
      metaStore.createIndex("by_name", "name", { unique: false });
    }

    if (!db.objectStoreNames.contains(STORE_DATA)) {
      db.createObjectStore(STORE_DATA, { keyPath: "id" });
    }

    if (!db.objectStoreNames.contains(STORE_APP_STATE)) {
      db.createObjectStore(STORE_APP_STATE, { keyPath: "key" });
    }
  }
}
