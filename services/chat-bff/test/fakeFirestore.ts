import type { Firestore } from "@google-cloud/firestore";

// Firestore EN MEMORIA para los tests unitarios de los contadores (budget/ratelimit).
// Implementa solo lo que esos módulos usan: `collection(c).doc(id)` + `runTransaction` con
// `tx.get(ref) -> { exists, get(field) }` y `tx.set(ref, data, { merge })`. El estado persiste
// entre llamadas, así que se puede verificar el incremento del contador.
export function makeFakeDb(): Firestore {
  const store = new Map<string, Record<string, unknown>>();

  const tx = {
    async get(ref: { _key: string }) {
      const data = store.get(ref._key);
      return {
        exists: data !== undefined,
        get: (field: string) => data?.[field],
      };
    },
    set(ref: { _key: string }, data: Record<string, unknown>, opts?: { merge?: boolean }) {
      const prev = opts?.merge ? store.get(ref._key) ?? {} : {};
      store.set(ref._key, { ...prev, ...data });
    },
  };

  const fake = {
    collection(name: string) {
      return { doc: (id: string) => ({ _key: `${name}/${id}` }) };
    },
    runTransaction: async <T>(fn: (t: typeof tx) => Promise<T>): Promise<T> => fn(tx),
  };

  // El código usa solo el subconjunto de arriba; el cast evita reimplementar toda la API.
  return fake as unknown as Firestore;
}
