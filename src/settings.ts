import { DEFAULT_SETTINGS } from "./rules.js";
import type { GameSettings } from "./rules.js";

const STORAGE_KEY = "strates.settings.v1";
type SettingsStorage = Pick<Storage, "getItem" | "setItem">;

function defaultStorage(): SettingsStorage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export function normalizeSettings(value: unknown): GameSettings {
  const record = value && typeof value === "object" ? value as Record<string, unknown> : {};
  return {
    ballCollisions: typeof record.ballCollisions === "boolean" ? record.ballCollisions : DEFAULT_SETTINGS.ballCollisions,
  };
}

export function readSettings(storage = defaultStorage()): GameSettings {
  if (!storage) return { ...DEFAULT_SETTINGS };
  try {
    const raw = storage.getItem(STORAGE_KEY);
    return raw ? normalizeSettings(JSON.parse(raw)) : { ...DEFAULT_SETTINGS };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function writeSettings(settings: GameSettings, storage = defaultStorage()) {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(normalizeSettings(settings)));
  } catch {
    // Stockage local indisponible : les paramètres restent actifs pour la session.
  }
}
