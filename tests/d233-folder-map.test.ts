/**
 * D233 · the 12 Drive folders with no product: each waits by its name, the owner picks a product, and the next scan uses the choice (before the code / alias match).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ settings: {} as Record<string, unknown>, products: [] as { productCode: string; name: string }[], aliases: [] as { productCode: string; alias: string }[] }));
vi.mock("@/server/db", () => ({ db: { productEconomics: { findMany: async () => h.products }, productAlias: { findMany: async () => h.aliases } } }));
vi.mock("@/server/settings", () => ({ getSetting: async (k: string) => h.settings[k] ?? {} }));

import { folderKey, folderRows, normalizeFolderMap, pickedProduct, withPick } from "@/core/folder-map";
import { productOfFolder } from "@/jobs/creative-intake";

describe("the choice (pure)", () => {
  it("is keyed by the folder's name, compared loosely", () => {
    const m = withPick({}, "  Hareer_Laser ", "HAR-1");
    expect(pickedProduct("hareer laser", m)).toBe("HAR-1");
    expect(pickedProduct("Hareer Laser 2", m)).toBeNull();
    expect(folderKey("حرير")).toBe(folderKey("حَرير"));
  });
  it("a null code takes the choice away; a blank name changes nothing", () => {
    const m = withPick({}, "A folder", "X");
    expect(withPick(m, "a  folder", null)).toEqual({});
    expect(withPick(m, "   ", "Y")).toEqual(m);
  });
  it("the saved setting is checked", () => {
    expect(normalizeFolderMap({ k: { folder: "F", code: "C" }, bad: { folder: "", code: "C" }, worse: 3, w: { folder: "G" } })).toEqual({ f: { folder: "F", code: "C" } });
    expect(normalizeFolderMap(null)).toEqual({});
    expect(normalizeFolderMap([1])).toEqual({});
  });
  it("the list: waiting folders first (once each, minus the chosen), then the chosen", () => {
    const map = withPick({}, "Chosen", "C1");
    const rows = folderRows(["Zed", "Alpha", "alpha", "chosen"], map);
    expect(rows).toEqual([{ folder: "Alpha", code: null }, { folder: "Zed", code: null }, { folder: "Chosen", code: "C1" }]);
    expect(folderRows([], {})).toEqual([]);
  });
});

describe("the scan reads the choice", () => {
  beforeEach(() => {
    h.settings = {};
    h.products = [{ productCode: "HAR-1", name: "حرير ليزر" }, { productCode: "TRF01", name: "ماء الكمأة" }];
    h.aliases = [];
  });
  it("a folder with nothing to go by has no product until the owner picks one", async () => {
    expect(await productOfFolder("Mystery folder 12")).toBeNull();
    h.settings["drive.folder_products"] = withPick({}, "Mystery folder 12", "HAR-1");
    expect(await productOfFolder("mystery folder 12")).toBe("HAR-1");
  });
  it("the choice wins over a guess from the name", async () => {
    expect(await productOfFolder("TRF01 old")).toBe("TRF01");
    h.settings["drive.folder_products"] = withPick({}, "TRF01 old", "HAR-1");
    expect(await productOfFolder("TRF01 old")).toBe("HAR-1");
  });
  it("a choice for a product that no longer exists is ignored", async () => {
    h.settings["drive.folder_products"] = withPick({}, "Gone", "NOPE");
    expect(await productOfFolder("Gone")).toBeNull();
  });
});
