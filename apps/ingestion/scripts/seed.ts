import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import bcrypt from "bcryptjs";

// Crea el admin inicial en Firestore si no existe. Idempotente: se corre en cada
// arranque. Credenciales vía ADMIN_EMAIL / ADMIN_PASSWORD (env). Self-contained
// (no usa el alias @ para que tsx lo ejecute sin config extra).
const projectId = process.env.GOOGLE_CLOUD_PROJECT ?? "telco-rag-dev";
if (!getApps().length) initializeApp({ projectId });
const db = getFirestore();

async function main() {
  const email = (process.env.ADMIN_EMAIL ?? "admin@telco.local").toLowerCase().trim();
  // SEC-2: sin contraseña por defecto. Si no se define ADMIN_PASSWORD, abortar (fail-fast)
  // en vez de crear un admin con una credencial pública del repo.
  const password = process.env.ADMIN_PASSWORD;
  if (!password) {
    console.error("[seed] ADMIN_PASSWORD no está definido. Aborta (no se crea admin con clave por defecto).");
    process.exit(1);
  }

  const ref = db.collection("users").doc(email);
  if ((await ref.get()).exists) {
    console.log(`[seed] admin ya existe: ${email}`);
    return;
  }

  await ref.set({
    email,
    name: "Administrador",
    passwordHash: await bcrypt.hash(password, 10),
    role: "ADMIN",
    active: true,
    createdAt: new Date(),
  });
  console.log(`[seed] admin creado: ${email}`);
}

main()
  .catch((e) => {
    console.error("[seed] error", e);
    process.exit(1);
  })
  .then(() => process.exit(0));
