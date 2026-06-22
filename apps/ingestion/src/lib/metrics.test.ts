import { describe, it, expect } from "vitest";
import { getOperationalMetrics, type DbReader } from "./metrics";

function fakeDb(behavior: { exists: boolean; count?: number } | "throw"): DbReader {
  return {
    collection: () => ({
      doc: () => ({
        get: async () => {
          if (behavior === "throw") throw new Error("firestore caído");
          return { exists: behavior.exists, get: () => behavior.count };
        },
      }),
    }),
  };
}

describe("getOperationalMetrics", () => {
  it("devuelve el count cuando el doc existe", async () => {
    expect((await getOperationalMetrics(fakeDb({ exists: true, count: 42 }))).chatTurnsToday).toBe(42);
  });

  it("devuelve 0 cuando el doc no existe", async () => {
    expect((await getOperationalMetrics(fakeDb({ exists: false }))).chatTurnsToday).toBe(0);
  });

  it("devuelve 0 (sin lanzar) si Firestore falla", async () => {
    expect((await getOperationalMetrics(fakeDb("throw"))).chatTurnsToday).toBe(0);
  });
});
