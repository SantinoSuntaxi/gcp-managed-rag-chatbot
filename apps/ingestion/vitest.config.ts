import { defineConfig } from "vitest/config";

// Tests UNITARIOS de lógica pura de la app de ingesta (validación, ficha, markdown…).
// Entorno node: no necesitan DOM. Los componentes React se cubren con Playwright (e2e).
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
  },
});
