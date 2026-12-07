/**
 * D234 · the Zaki Task app's side of the server: its own device kind, a data-only message (so the app can ring like a call), and the public Firebase options it starts with.
 */
import { describe, expect, it } from "vitest";
import { androidConfigFromEnv, buildMessage } from "@/adapters/fcm";
import { DeviceInput } from "@/server/push-devices";

const base = { title: "قرار أحمر", body: "تكبير حملة", href: "/inbox", id: "n1", kind: "approval", origin: "https://mb.example.test" };

describe("the message for the app", () => {
  it("is data only (no notification block), high priority, every value a string", () => {
    const { message } = buildMessage({ kind: "fcm_android", token: "tok_123456789" }, { ...base, ring: true, ringing: { vibrate: [800, 300, 800], renotify: true, silent: false, tone: "default" }, repeat: 2 });
    expect(message).not.toHaveProperty("notification");
    expect(message).not.toHaveProperty("webpush");
    expect(message.token).toBe("tok_123456789");
    expect((message.android as { priority: string }).priority).toBe("HIGH");
    const data = message.data as Record<string, string>;
    expect(data).toMatchObject({ title: "قرار أحمر", body: "تكبير حملة", href: "/inbox", id: "n1", kind: "approval", ring: "1", repeat: "2", tone: "default", vibrate: "800,300,800", silent: "0" });
    expect(Object.values(data).every((v) => typeof v === "string")).toBe(true);
  });
  it("a plain notice carries ring 0 and no ring fields", () => {
    const data = buildMessage({ kind: "fcm_android", token: "tok_123456789" }, { ...base, ring: false }).message.data as Record<string, string>;
    expect(data.ring).toBe("0");
    expect(data).not.toHaveProperty("vibrate");
  });
  it("the browser kinds are unchanged", () => {
    expect(buildMessage({ kind: "fcm_fid", token: "abcdefgh1" }, { ...base, ring: false }).message).toHaveProperty("notification");
  });
});

describe("the device and the options", () => {
  it("fcm_android is a device kind", () => {
    expect(DeviceInput.parse({ token: "abcdefgh1:APA91b-x", kind: "fcm_android", platform: "android" }).kind).toBe("fcm_android");
    expect(DeviceInput.safeParse({ token: "abcdefgh1", kind: "other" }).success).toBe(false);
  });
  it("the app's Firebase options need its own Android App ID", () => {
    const env = { FIREBASE_API_KEY: "AIzaSy-x", FIREBASE_PROJECT_ID: "proj", FIREBASE_MESSAGING_SENDER_ID: "123456789012", FIREBASE_APP_ID: "1:123456789012:web:abc" };
    expect(androidConfigFromEnv(env)).toBeNull();
    expect(androidConfigFromEnv({ ...env, FIREBASE_ANDROID_APP_ID: "1:123456789012:web:abc" })).toBeNull();
    expect(androidConfigFromEnv({ ...env, FIREBASE_ANDROID_APP_ID: "1:123456789012:android:0a1b2c" })).toEqual({ apiKey: "AIzaSy-x", projectId: "proj", messagingSenderId: "123456789012", appId: "1:123456789012:android:0a1b2c" });
  });
});
