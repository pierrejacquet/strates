import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "./rules.js";
import { normalizeSettings, readSettings, writeSettings } from "./settings.js";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

describe("paramètres de jeu", () => {
  it("active les collisions de billes par défaut et relit les valeurs sauvegardées", () => {
    const storage = memoryStorage();
    expect(readSettings(storage)).toEqual(DEFAULT_SETTINGS);
    writeSettings({ ballCollisions: false }, storage);
    expect(readSettings(storage)).toEqual({ ballCollisions: false });
  });

  it("retombe sur les valeurs par défaut pour une sauvegarde invalide", () => {
    expect(normalizeSettings({ ballCollisions: "oui" })).toEqual(DEFAULT_SETTINGS);
    expect(readSettings({ getItem: () => "{", setItem: () => {} })).toEqual(DEFAULT_SETTINGS);
  });
});
