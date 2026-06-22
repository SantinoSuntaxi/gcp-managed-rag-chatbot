import { initializeApp, getApps } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import bcrypt from "bcryptjs";

// Diagnóstico + reset del admin. Útil cuando el emulador de Firestore se reinició
// y el hash quedó inconsistente. Reescribe el admin con la contraseña de ADMIN_PASSWORD.
const projectId = process.env.GOOGLE_CLOUD_PROJECT ?? "telco-rag-dev";
if (!getApps().length) initializeApp({ projectId });
const db = getFirestore();

async function main() {
  const email = (process.env.ADMIN_EMAIL ?? "admin@telco.local").toLowerCase().trim();
  // SEC-2: sin contraseña por defecto; LOG-1: nunca se imprime la contraseña en claro.
  const password = process.env.ADMIN_PASSWORD;
  if (!password) {
    console.error("[reset] ADMIN_PASSWORD no está definido. Aborta (no se reescribe el admin con clave por defecto).");
    process.exit(1);
  }

  const ref = db.collection("users").doc(email);
  const snap = await ref.get();

  console.log(`[reset] email=${email}  existe=${snap.exists}`);
  if (snap.exists) {
    const data = snap.data()!;
    const matches = data.passwordHash ? await bcrypt.compare(password, data.passwordHash) : false;
    console.log(`[reset] ¿la contraseña de ADMIN_PASSWORD coincide con el hash actual? ${matches}`);
    console.log(`[reset] active=${data.active}  role=${data.role}`);
  }

  // Reescribe siempre, con hash fresco de la contraseña de ADMIN_PASSWORD.
  await ref.set({
    email,
    name: "Administrador",
    passwordHash: await bcrypt.hash(password, 10),
    role: "ADMIN",
    active: true,
    createdAt: new Date(),
  });
  console.log(`[reset] ✅ admin reescrito (rol ADMIN, activo). Contraseña tomada de ADMIN_PASSWORD.`);
}

main().catch((e) => { console.error("[reset] error", e); process.exit(1); }).then(() => process.exit(0));
