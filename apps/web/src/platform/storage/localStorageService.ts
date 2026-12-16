import type { IStorageService } from "./types";

/**
 * Safe browser localStorage-backed implementation of IStorageService.
 *
 * Gracefully degrades to no-op/defaultValue during SSR, private browsing modes,
 * QuotaExceededError, or malformed JSON in storage.
 */
export class LocalStorageService implements IStorageService {
  private getStorage(): Storage | null {
    if (typeof window === "undefined") {
      return null;
    }
    try {
      return window.localStorage ?? null;
    } catch {
      return null;
    }
  }

  getItem<T>(key: string, defaultValue: T): T {
    const storage = this.getStorage();
    if (!storage) {
      return defaultValue;
    }
    try {
      const raw = storage.getItem(key);
      if (raw === null) {
        return defaultValue;
      }
      return JSON.parse(raw) as T;
    } catch {
      return defaultValue;
    }
  }

  setItem<T>(key: string, value: T): void {
    const storage = this.getStorage();
    if (!storage) {
      return;
    }
    try {
      storage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore quota / security errors so gameplay is never interrupted.
    }
  }

  removeItem(key: string): void {
    const storage = this.getStorage();
    if (!storage) {
      return;
    }
    try {
      storage.removeItem(key);
    } catch {
      // Ignore storage access errors.
    }
  }
}

export const localStorageService: IStorageService = new LocalStorageService();
