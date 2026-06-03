import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { AdminClient } from "./admin-client";

// Página de administración: solo ADMIN. Carga usuarios y auditoría del servidor.
export default async function AdminPage() {
  const session = await auth();
  if (session?.user?.role !== "ADMIN") redirect("/documents");

  const [users, audits] = await Promise.all([
    prisma.user.findMany({ orderBy: { createdAt: "asc" } }),
    prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { user: { select: { email: true } } },
    }),
  ]);

  return (
    <AdminClient
      users={users.map((u) => ({
        id: u.id,
        email: u.email,
        name: u.name,
        role: u.role,
        active: u.active,
      }))}
      audits={audits.map((a) => ({
        id: a.id,
        when: a.createdAt.toISOString(),
        who: a.user?.email ?? "—",
        action: a.action,
        target: a.target ?? "",
        detail: a.detail ?? "",
      }))}
    />
  );
}
