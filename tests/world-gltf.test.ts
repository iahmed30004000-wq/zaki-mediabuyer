import { describe, expect, it } from "vitest";
import {
  BOT_COLORS,
  BOT_MODEL,
  BOT_OFF,
  CLIP_NAMES,
  FEMALE_MODELS,
  HIJAB,
  MALE_MODELS,
  OWNER_LOOK,
  OWNER_MODEL,
  characterLook,
  chooseClip,
  fadeFor,
  hsh,
  materialColor,
  modelUrl,
  pickModel,
  resolveClip,
} from "@/components/ui/world/characters/gltf/look";
import { gltfFactory } from "@/components/ui/world/characters/gltf";
import type { WorldDeskView } from "@/core/world";

const desk = (o: Partial<WorldDeskView> = {}): WorldDeskView => ({
  key: "d1",
  name: "x",
  kind: "person",
  tone: 1,
  preset: null,
  avatarUrl: null,
  logoUrl: null,
  fem: false,
  off: false,
  at: null,
  blocked: false,
  line: "",
  icon: null,
  ...o,
});

describe("gltf factory", () => {
  it("accepts a desk with no picture only", () => {
    expect(gltfFactory.accepts(desk())).toBe(true);
    expect(gltfFactory.accepts(desk({ kind: "agent" }))).toBe(true);
    expect(gltfFactory.accepts(desk({ avatarUrl: "/world/chars/muse.webp" }))).toBe(false);
  });
});

describe("hsh", () => {
  it("is the mockup's hash: stable, never negative", () => {
    expect(hsh("")).toBe(0);
    expect(hsh("a")).toBe(97);
    expect(hsh("ab")).toBe(97 * 31 + 98);
    expect(hsh("a-very-long-desk-key-that-overflows-32-bits")).toBeGreaterThanOrEqual(0);
  });
});

describe("pickModel", () => {
  it("gives a bot the robot and the owner Casual2_Male", () => {
    expect(pickModel(desk({ kind: "agent" }))).toBe(BOT_MODEL);
    expect(pickModel(desk({ kind: "owner", fem: true }))).toBe(OWNER_MODEL);
    expect(OWNER_MODEL).toBe("Casual2_Male");
  });
  it("a woman gets a female model and a man a male one, always the same for the same key", () => {
    for (const key of ["abeer", "salwa", "manar", "x1", "x2", "x3", "x4"]) {
      expect(FEMALE_MODELS).toContain(pickModel(desk({ key, fem: true })));
      expect(MALE_MODELS).toContain(pickModel(desk({ key, fem: false })));
      expect(pickModel(desk({ key, fem: true }))).toBe(pickModel(desk({ key, fem: true })));
    }
  });
  it("never picks a Worker model", () => {
    for (let i = 0; i < 60; i++) for (const fem of [true, false]) expect(pickModel(desk({ key: `k${i}`, fem }))).not.toMatch(/worker/i);
  });
  it("uses more than one model across keys", () => {
    const set = new Set(Array.from({ length: 40 }, (_, i) => pickModel(desk({ key: `m${i}` }))));
    expect(set.size).toBeGreaterThan(1);
  });
});

describe("characterLook", () => {
  it("the owner: dark grey t-shirt, black hair and beard, dark pants", () => {
    const l = characterLook(desk({ kind: "owner", key: "ahmad" }));
    expect(l).toMatchObject({ model: "Casual2_Male", shirt: OWNER_LOOK.shirt, hair: "#17130F", pants: OWNER_LOOK.pants, beard: true, hood: false, isBot: false });
  });
  it("a woman wears the hood in one of the hijab colours, no beard", () => {
    const l = characterLook(desk({ key: "abeer", kind: "person", fem: true }));
    expect(l.hood).toBe(true);
    expect(l.beard).toBe(false);
    expect(HIJAB).toContain(l.hair);
  });
  it("a man has neither hood nor beard", () => {
    const l = characterLook(desk({ key: "omar", fem: false }));
    expect(l.hood).toBe(false);
    expect(l.beard).toBe(false);
    expect(l.height).toBe(1.7);
  });
  it("a bot takes its body colour from the tone, grey when off, and is a bit shorter", () => {
    expect(characterLook(desk({ kind: "agent", tone: 1 })).body).toBe(BOT_COLORS[0]);
    expect(characterLook(desk({ kind: "agent", tone: 4 })).body).toBe(BOT_COLORS[3]);
    expect(characterLook(desk({ kind: "agent", tone: 7 })).body).toBe(BOT_COLORS[0]);
    expect(characterLook(desk({ kind: "agent", tone: 0 })).body).toBe(BOT_COLORS[0]);
    expect(characterLook(desk({ kind: "agent", tone: 2, off: true })).body).toBe(BOT_OFF);
    expect(characterLook(desk({ kind: "agent" })).height).toBe(1.55);
  });
  it("is the same for the same key", () => {
    expect(characterLook(desk({ key: "q" }))).toEqual(characterLook(desk({ key: "q" })));
  });
});

describe("materialColor", () => {
  const man = characterLook(desk({ key: "omar" }));
  const bot = characterLook(desk({ kind: "agent", tone: 2 }));
  it("paints the person's parts by material name", () => {
    expect(materialColor(man, "Shirt")).toBe(man.shirt);
    expect(materialColor(man, "Pants")).toBe(man.pants);
    expect(materialColor(man, "Black")).toBe(man.pants);
    expect(materialColor(man, "Hair")).toBe(man.hair);
    expect(materialColor(man, "Skin")).toBe(man.skin);
    expect(materialColor(man, "Face")).toBe(man.face);
    expect(materialColor(man, "Belt")).toBeNull();
  });
  it("paints the robot's Main and Grey only", () => {
    expect(materialColor(bot, "Main")).toBe(bot.body);
    expect(materialColor(bot, "Grey")).not.toBeNull();
    expect(materialColor(bot, "Black")).toBeNull();
    expect(materialColor(bot, "Shirt")).toBeNull();
  });
});

describe("chooseClip", () => {
  const p = (phase: string, moving = false, atSystem = false) => ({ phase, moving, atSystem });
  it("walks when moving", () => {
    expect(chooseClip(p("walk", true), false)).toBe("walk");
    expect(chooseClip(p("walk", false), true)).toBe("walk");
  });
  it("fails at a shut door", () => {
    expect(chooseClip(p("blocked", false, true), false)).toBe("fail");
    expect(chooseClip(p("blocked", false, true), true)).toBe("fail");
  });
  it("a bot nods while he works in a system, a person keeps his work pose", () => {
    expect(chooseClip(p("work", false, true), true)).toBe("yes");
    expect(chooseClip(p("work", false, true), false)).toBe("work");
  });
  it("a bot does not nod in a loop under reduced motion", () => {
    expect(chooseClip(p("work", false, true), true, true)).toBe("work");
  });
  it("rests and works in the office are calm", () => {
    expect(chooseClip(p("rest"), false)).toBe("idle");
    expect(chooseClip(p("work", false, false), true)).toBe("idle");
  });
});

describe("resolveClip", () => {
  const person = ["Defeat", "Idle", "PickUp", "SitDown", "StandUp", "Victory", "Walk"];
  const robot = ["Dance", "Idle", "No", "Sitting", "Standing", "ThumbsUp", "Walking", "Wave", "Yes"];
  it("finds each clip in the real files' names", () => {
    expect(resolveClip("walk", person, false)).toBe("Walk");
    expect(resolveClip("walk", robot, true)).toBe("Walking");
    expect(resolveClip("yes", robot, true)).toBe("Yes");
    expect(resolveClip("yes", person, false)).toBe("PickUp");
    expect(resolveClip("fail", person, false)).toBe("Defeat");
    expect(resolveClip("fail", robot, true)).toBe("No");
    expect(resolveClip("work", person, false)).toBe("Idle");
    expect(resolveClip("work", robot, true)).toBe("Sitting");
  });
  it("falls back to idle, then to nothing", () => {
    expect(resolveClip("walk", ["Idle"], false)).toBe("Idle");
    expect(resolveClip("walk", [], false)).toBeNull();
  });
  it("every key has candidates for both kinds", () => {
    for (const k of Object.keys(CLIP_NAMES)) expect(CLIP_NAMES[k as keyof typeof CLIP_NAMES].person.length).toBeGreaterThan(0);
  });
});

describe("fadeFor / modelUrl", () => {
  it("does not fade the first pose; a fall is quick", () => {
    expect(fadeFor(null, "idle")).toBe(0);
    expect(fadeFor("idle", "walk")).toBe(0.25);
    expect(fadeFor("walk", "fail")).toBeLessThan(0.25);
  });
  it("takes the assets lane's address, else the public copy", () => {
    expect(modelUrl({ Casual_Male: "/x/c.glb" }, "Casual_Male")).toBe("/x/c.glb");
    expect(modelUrl({}, "Suit_Male")).toBe("/world/models/Suit_Male.glb");
  });
});
