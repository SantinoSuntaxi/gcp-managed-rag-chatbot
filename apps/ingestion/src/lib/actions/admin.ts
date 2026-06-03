"use server";

import { z } from "zod";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { db, USERS } from "@/lib/db";
import { recordAudit } from "@/lib/audit";
import { ROLES } from "@/lib/roles";

export type ActionResult = { ok: true } | { ok: false; error: string };

// Todas las acciones de admin verifican el rol del lado servidor (no se confía
// en que la UI oculte botones). Defensa real, no cosmética.
async function requireAdmin() {
  const session = await auth();
  if (session?.user?.role !== "ADMIN") return null;
  return session.user;
}

const createSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1),
  password: z.string().min(8, "mínimo 8 caracteres"),
  role: z.enum(ROLES),
});

export async function createUser(input: unknown): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "no autorizado" };

  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "datos inválidos" };

  const email = parsed.data.email.toLowerCase().trim();
  const ref = db.collection(USERS).doc(email); // email como ID = unicidad garantizada
  if ((await ref.get()).exists) return { ok: false, error: "ese correo ya existe" };

  await ref.set({
    email,
    name: parsed.data.name,
    role: parsed.data.role,
    active: true,
    passwordHash: await bcrypt.hash(parsed.data.password, 10),
    createdAt: new Date(),
  });
  await recordAudit({ userId: admin.id, action: "USER_CREATE", target: email, detail: { role: parsed.data.role } });
  revalidatePath("/admin");
  return { ok: true };
}

const updateSchema = z.object({
  userId: z.string().min(1), // = email (ID del doc)
  active: z.boolean().optional(),
  role: z.enum(ROLES).optional(),
});

export async function updateUser(input: unknown): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "no autorizado" };

  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "datos inválidos" };
  const { userId, ...data } = parsed.data;

  // No permitir que el admin se desactive/despromueva a sí mismo (evita quedar fuera).
  if (userId === admin.id && (data.active === false || data.role === "EDITOR")) {
    return { ok: false, error: "no puedes quitarte tus propios permisos" };
  }

  await db.collection(USERS).doc(userId).update(data);
  await recordAudit({ userId: admin.id, action: "USER_UPDATE", target: userId, detail: data });
  revalidatePath("/admin");
  return { ok: true };
}
