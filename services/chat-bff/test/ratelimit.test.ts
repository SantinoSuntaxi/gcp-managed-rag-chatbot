import { describe, it, expect, beforeAll } from "vitest";
import { makeFakeDb } from "./fakeFirestore.js";

let rl: typeof import("../src/ratelimit.js");

beforeAll(async () => {
  rl = await import("../src/ratelimit.js");
});

describe("ratelimit — ventana fija de 60s", () => {
  it("permite hasta el límite y luego corta", async () => {
    const db = makeFakeDb();
    const now = 1000;
    expect(await rl.checkRateLimit(db, "ip:1.2.3.4", 2, now)).toEqual({ allowed: true, remaining: 1 });
    expect(await rl.checkRateLimit(db, "ip:1.2.3.4", 2, now)).toEqual({ allowed: true, remaining: 0 });
    const third = await rl.checkRateLimit(db, "ip:1.2.3.4", 2, now); // 3ª > 2
    expect(third.allowed).toBe(false);
    expect(third.remaining).toBe(0);
  });

  it("la ventana se reinicia al pasar el minuto", async () => {
    const db = makeFakeDb();
    expect((await rl.checkRateLimit(db, "ip:1.2.3.4", 1, 0)).allowed).toBe(true); // ventana 0, count=1
    expect((await rl.checkRateLimit(db, "ip:1.2.3.4", 1, 30)).allowed).toBe(false); // misma ventana, count=2 > 1
    expect((await rl.checkRateLimit(db, "ip:1.2.3.4", 1, 60)).allowed).toBe(true); // ventana 1 (doc nuevo), count=1
  });

  it("claves distintas no interfieren entre sí", async () => {
    const db = makeFakeDb();
    const now = 1000;
    expect((await rl.checkRateLimit(db, "ip:a", 1, now)).allowed).toBe(true);
    expect((await rl.checkRateLimit(db, "sid:b", 1, now)).allowed).toBe(true); // contador propio
  });
});
