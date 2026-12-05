import { describe, expect, it } from "vitest";
import { DEFAULT_POOL, DEFAULT_POOL_WAIT_S, poolUrl } from "@/core/db-pool";

const URL0 = "postgresql://u:p%40ss@db:5432/mediabuyer";
describe("the database pool (D194)", () => {
  it("adds the size and the wait to an address that says neither", () => {
    const u = new URL(poolUrl(URL0, {}));
    expect(u.searchParams.get("connection_limit")).toBe(String(DEFAULT_POOL));
    expect(u.searchParams.get("pool_timeout")).toBe(String(DEFAULT_POOL_WAIT_S));
    expect(u.username).toBe("u");
    expect(u.password).toBe("p%40ss");
  });
  it("takes the size and the wait from the environment, and ignores a value that makes no sense", () => {
    expect(new URL(poolUrl(URL0, { DB_POOL_SIZE: "25", DB_POOL_WAIT_S: "30" })).searchParams.get("connection_limit")).toBe("25");
    expect(new URL(poolUrl(URL0, { DB_POOL_SIZE: "0" })).searchParams.get("connection_limit")).toBe(String(DEFAULT_POOL));
    expect(new URL(poolUrl(URL0, { DB_POOL_SIZE: "abc", DB_POOL_WAIT_S: "-1" })).searchParams.get("pool_timeout")).toBe(String(DEFAULT_POOL_WAIT_S));
  });
  it("an address that already says its own is left as it is; another kind of address is untouched", () => {
    expect(poolUrl(`${URL0}?connection_limit=5&pool_timeout=3`, { DB_POOL_SIZE: "40" })).toBe(`${URL0}?connection_limit=5&pool_timeout=3`);
    expect(poolUrl("file:./dev.db", {})).toBe("file:./dev.db");
  });
});
