import { redirect } from "next/navigation";
import { Timestamp } from "firebase-admin/firestore";
import { auth } from "@/auth";
import { db, USERS, AUDIT_LOGS } from "@/lib/db";
import { getOperationalMetrics } from "@/lib/metrics";
import type { UserDoc } from "@/lib/roles";
import { AdminClient } from "./admin-client";

export const dynamic = "force-dynamic";

function toIso(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (value instanceof Date) return value.toISOString();
  return "";
}

function isToday(iso: string): boolean {
  if (!iso) return false;
  return new Date(iso).toDateString() === new Date().toDateString();
}

export default async function AdminPage() {
  const session = await auth();
  if (session?.user?.role !== "ADMIN") redirect("/documents");

  const [usersSnap, auditSnap, metrics] = await Promise.all([
    db.collection(USERS).orderBy("createdAt", "asc").get(),
    db.collection(AUDIT_LOGS).orderBy("createdAt", "desc").limit(200).get(),
    getOperationalMetrics(),
  ]);

  const users = usersSnap.docs.map((d) => {
    const u = d.data() as UserDoc;
    return { id: d.id, email: u.email, name: u.name, role: u.role, active: u.active };
  });

  const audits = auditSnap.docs.map((d) => {
    const a = d.data();
    return {
      id: d.id,
      when: toIso(a.createdAt),
      who: a.userId ?? "—",
      action: a.action ?? "",
      target: a.target ?? "",
      detail: a.detail ?? "",
    };
  });

  // Estadísticas calculadas del lado servidor
  const loginsToday = audits.filter((a) => a.action === "LOGIN" && isToday(a.when)).length;
  const docsToday   = audits.filter((a) => a.action === "DOCUMENT_PUBLISH" && isToday(a.when)).length;
  const totalDocs   = audits.filter((a) => a.action === "DOCUMENT_PUBLISH").length;

  return (
    <AdminClient
      users={users}
      audits={audits.slice(0, 100)}
      stats={{
        loginsToday,
        docsToday,
        totalDocs,
        totalUsers: users.filter((u) => u.active).length,
        chatTurnsToday: metrics.chatTurnsToday,
      }}
    />
  );
}
