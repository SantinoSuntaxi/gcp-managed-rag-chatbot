import { describe, it, expect, beforeAll } from "vitest";
import { makeFakeDb } from "./fakeFirestore.js";

// Los topes se controlan ANTES de importar config.js (se valida al cargar).
process.env.SESSION_SIGNING_KEY ??= "test-signing-key-aaaaaaaaaaaa";
process.env.BUDGET_MAX_TURNS_PER_SESSION = "2";
process.env.BUDGET_MAX_TURNS_PER_DAY_GLOBAL = "3";

let budget: typeof import("../src/budget.js");

beforeAll(async () => {
  budget = await import("../src/budget.js");
});

describe("budget — kill-switch de costo", () => {
  it("permite un turno bajo ambos topes", async () => {
    const d = await budget.consumeTurn(makeFakeDb(), "sid-1", "2026-06-21");
    expect(d.allowed).toBe(true);
  });

  it("corta por tope de SESIÓN (session_turns_exceeded)", async () => {
    const db = makeFakeDb();
    expect((await budget.consumeTurn(db, "sid-1", "2026-06-21")).allowed).toBe(true); // sesión=1
    expect((await budget.consumeTurn(db, "sid-1", "2026-06-21")).allowed).toBe(true); // sesión=2
    const third = await budget.consumeTurn(db, "sid-1", "2026-06-21"); // sesión=3 > 2
    expect(third.allowed).toBe(false);
    expect(third.reason).toBe("session_turns_exceeded");
  });

  it("corta por tope GLOBAL diario (global_daily_exceeded)", async () => {
    const db = makeFakeDb();
    // sids distintos → el tope por sesión nunca se alcanza; el contador global acumula.
    expect((await budget.consumeTurn(db, "a", "2026-06-21")).allowed).toBe(true); // global=1
    expect((await budget.consumeTurn(db, "b", "2026-06-21")).allowed).toBe(true); // global=2
    expect((await budget.consumeTurn(db, "c", "2026-06-21")).allowed).toBe(true); // global=3
    const fourth = await budget.consumeTurn(db, "d", "2026-06-21"); // global=4 > 3
    expect(fourth.allowed).toBe(false);
    expect(fourth.reason).toBe("global_daily_exceeded");
  });

  it("el contador global es por día (otro dayKey reinicia)", async () => {
    const db = makeFakeDb();
    await budget.consumeTurn(db, "a", "2026-06-21"); // global día1 = 1
    await budget.consumeTurn(db, "b", "2026-06-21"); // = 2
    await budget.consumeTurn(db, "c", "2026-06-21"); // = 3 (tope)
    const otherDay = await budget.consumeTurn(db, "e", "2026-06-22"); // otro doc global → permitido
    expect(otherDay.allowed).toBe(true);
  });

  it("refundTurn devuelve el turno al contador global (BUDGET-1)", async () => {
    const db = makeFakeDb();
    await budget.consumeTurn(db, "a", "d"); // global=1
    await budget.consumeTurn(db, "b", "d"); // global=2
    expect((await budget.consumeTurn(db, "c", "d")).allowed).toBe(true); // global=3 (tope, permitido)

    // El turno de "c" falla en el stream antes de producir salida → se devuelve.
    await budget.refundTurn(db, "c", "d"); // global 3→2

    // Hay cupo de nuevo: sin el refund, "e" sería el 4º y quedaría bloqueado.
    expect((await budget.consumeTurn(db, "e", "d")).allowed).toBe(true); // global 2→3
    expect((await budget.consumeTurn(db, "f", "d")).allowed).toBe(false); // global 3→4 > 3
  });

  it("refundTurn nunca baja el contador de 0", async () => {
    const db = makeFakeDb();
    await budget.refundTurn(db, "nuevo", "d"); // no había nada que devolver
    expect((await budget.consumeTurn(db, "nuevo", "d")).allowed).toBe(true); // parte de 1, no de -1
  });
});
