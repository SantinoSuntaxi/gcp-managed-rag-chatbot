"use server";

import { z } from "zod";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { Role } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { recordAudit } from "@/lib/audit";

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
  role: z.nativeEnum(Role),
});

export async function createUser(input: unknown): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "no autorizado" };

  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "datos inválidos" };

  const email = parsed.data.email.toLowerCase().trim();
  if (await prisma.user.findUnique({ where: { email } })) {
    return { ok: false, error: "ese correo ya existe" };
  }

  await prisma.user.create({
    data: {
      email,
      name: parsed.data.name,
      role: parsed.data.role,
      passwordHash: await bcrypt.hash(parsed.data.password, 10),
    },
  });
  await recordAudit({ userId: admin.id, action: "USER_CREATE", target: email, detail: { role: parsed.data.role } });
  revalidatePath("/admin");
  return { ok: true };
}

const updateSchema = z.object({
  userId: z.string().min(1),
  active: z.boolean().optional(),
  role: z.nativeEnum(Role).optional(),
});

export async function updateUser(input: unknown): Promise<ActionResult> {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "no autorizado" };

  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "datos inválidos" };
  const { userId, ...data } = parsed.data;

  // No permitir que el admin se desactive/despromueva a sí mismo (evita quedar fuera).
  if (userId === admin.id && (data.active === false || data.role === Role.EDITOR)) {
    return { ok: false, error: "no puedes quitarte tus propios permisos" };
  }

  await prisma.user.update({ where: { id: userId }, data });
  await recordAudit({ userId: admin.id, action: "USER_UPDATE", target: userId, detail: data });
  revalidatePath("/admin");
  return { ok: true };
}
