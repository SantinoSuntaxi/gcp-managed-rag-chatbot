import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

// Crea el admin inicial si no existe. Idempotente: se puede correr en cada
// arranque. Credenciales vía ADMIN_EMAIL / ADMIN_PASSWORD (env).
const prisma = new PrismaClient();

async function main() {
  const email = process.env.ADMIN_EMAIL ?? "admin@telco.local";
  const password = process.env.ADMIN_PASSWORD ?? "Admin12345!";

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`[seed] admin ya existe: ${email}`);
    return;
  }

  await prisma.user.create({
    data: {
      email,
      name: "Administrador",
      passwordHash: await bcrypt.hash(password, 10),
      role: Role.ADMIN,
    },
  });
  console.log(`[seed] admin creado: ${email}`);
}

main()
  .catch((e) => {
    console.error("[seed] error", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
