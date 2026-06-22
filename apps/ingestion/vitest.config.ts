import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Tests UNITARIOS de lógica pura de la app de ingesta (validación, ficha, markdown…).
// Entorno node: no necesitan DOM. Los componentes React se cubren con Playwright (e2e).
export default defineConfig({
  resolve: {
    // Mismo alias "@/" que tsconfig, para que los módulos bajo test resuelvan sus imports.
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
  },
});
