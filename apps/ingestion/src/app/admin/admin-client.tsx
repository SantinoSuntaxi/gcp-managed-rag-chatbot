"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createUser, updateUser } from "@/lib/actions/admin";
import "./admin.css";

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: "EDITOR" | "ADMIN";
  active: boolean;
}

interface AuditRow {
  id: string;
  when: string;
  who: string;
  action: string;
  target: string;
  detail: string;
}

interface Stats {
  loginsToday: number;
  docsToday: number;
  totalDocs: number;
  totalUsers: number;
  chatTurnsToday: number;
}

interface Props {
  users: UserRow[];
  audits: AuditRow[];
  stats: Stats;
}

const ACTION_LABEL: Record<string, string> = {
  LOGIN:            "Login",
  LOGOUT:           "Logout",
  DOCUMENT_PUBLISH: "Publicación",
  DOCUMENT_EDIT:    "Edición",
  USER_CREATE:      "Usr creado",
  USER_UPDATE:      "Usr editado",
};

function timeAgo(iso: string): string {
  if (!iso) return "—";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days  = Math.floor(diff / 86400000);
  if (mins  < 1)  return "ahora";
  if (mins  < 60) return `${mins} min`;
  if (hours < 24) return `${hours} h`;
  return `${days} d`;
}

export function AdminClient({ users, audits, stats }: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<"users" | "audit" | "ingestion">("users");
  const [form, setForm] = useState({ email: "", name: "", password: "", role: "EDITOR" as const });
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [filter, setFilter] = useState("");

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await createUser(form);
    setMsg({ text: res.ok ? "Usuario creado ✓" : res.error, ok: res.ok });
    if (res.ok) { setForm({ email: "", name: "", password: "", role: "EDITOR" }); router.refresh(); }
  }

  async function toggle(u: UserRow, patch: Partial<Pick<UserRow, "active" | "role">>) {
    const res = await updateUser({ userId: u.id, ...patch });
    setMsg({ text: res.ok ? "Actualizado ✓" : res.error, ok: res.ok });
    router.refresh();
  }

  const filteredAudit = filter
    ? audits.filter((a) => a.action === filter || a.who.includes(filter))
    : audits;

  const ingestionLogs = audits.filter((a) => a.action === "DOCUMENT_PUBLISH");

  return (
    <main className="admin-layout">
      {/* Header */}
      <div className="admin-header">
        <div>
          <h1 className="admin-title">Administración</h1>
          <p className="admin-sub">Control de usuarios, sesiones y actividad</p>
        </div>
      </div>

      {/* Stats */}
      <div className="stat-grid">
        <div className="stat-card">
          <div className="stat-label">Logins hoy</div>
          <div className="stat-value">{stats.loginsToday}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Publicaciones hoy</div>
          <div className="stat-value">{stats.docsToday}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Turnos de chat hoy</div>
          <div className="stat-value">{stats.chatTurnsToday}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Total publicaciones</div>
          <div className="stat-value">{stats.totalDocs}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Usuarios activos</div>
          <div className="stat-value">{stats.totalUsers}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="admin-tabs">
        {(["users", "audit", "ingestion"] as const).map((t) => (
          <button
            key={t}
            type="button"
            className={`admin-tab${tab === t ? " admin-tab-active" : ""}`}
            onClick={() => setTab(t)}
          >
            {t === "users" ? "👥 Usuarios" : t === "audit" ? "📋 Auditoría" : "📦 Log de ingesta"}
          </button>
        ))}
      </div>

      {/* ── Usuarios ── */}
      {tab === "users" && (
        <div className="admin-panel">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Usuario</th>
                  <th>Rol</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div className="user-name">{u.name}</div>
                      <div className="user-email">{u.email}</div>
                    </td>
                    <td>
                      <span className={`badge ${u.role === "ADMIN" ? "badge-admin" : "badge-editor"}`}>
                        {u.role}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${u.active ? "badge-active" : "badge-inactive"}`}>
                        {u.active ? "Activo" : "Inactivo"}
                      </span>
                    </td>
                    <td>
                      <div className="user-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => toggle(u, { role: u.role === "ADMIN" ? "EDITOR" : "ADMIN" })}
                        >
                          {u.role === "ADMIN" ? "→ Editor" : "→ Admin"}
                        </button>
                        <button
                          type="button"
                          className={`btn btn-sm ${u.active ? "btn-danger" : "btn-secondary"}`}
                          onClick={() => toggle(u, { active: !u.active })}
                        >
                          {u.active ? "Desactivar" : "Activar"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Crear usuario */}
          <div className="admin-create-user">
            <h2 className="admin-section-title">Crear usuario</h2>
            {msg && (
              <div className={`alert ${msg.ok ? "alert-success" : "alert-error"}`}>
                {msg.text}
              </div>
            )}
            <form className="create-user-form" onSubmit={onCreate}>
              <div>
                <label className="label" htmlFor="cu-email">Correo</label>
                <input id="cu-email" className="input" type="email" placeholder="usuario@telco.com.ec"
                  value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
              </div>
              <div>
                <label className="label" htmlFor="cu-name">Nombre</label>
                <input id="cu-name" className="input" placeholder="Nombre completo"
                  value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </div>
              <div>
                <label className="label" htmlFor="cu-pass">Contraseña (mín. 8 caracteres)</label>
                <input id="cu-pass" className="input" type="password" placeholder="••••••••"
                  value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required />
              </div>
              <div>
                <label className="label" htmlFor="cu-role">Rol</label>
                <select id="cu-role" className="select"
                  value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as "EDITOR" })}>
                  <option value="EDITOR">Editor</option>
                  <option value="ADMIN">Administrador</option>
                </select>
              </div>
              <button type="submit" className="btn btn-primary">Crear usuario</button>
            </form>
          </div>
        </div>
      )}

      {/* ── Auditoría ── */}
      {tab === "audit" && (
        <div className="admin-panel">
          <div className="audit-filters">
            <label className="label" htmlFor="audit-filter">Filtrar por acción o usuario</label>
            <select id="audit-filter" className="select audit-filter-select"
              value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">Todos los eventos</option>
              {Object.entries(ACTION_LABEL).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Cuándo</th>
                  <th>Quién</th>
                  <th>Acción</th>
                  <th>Objetivo</th>
                  <th>Detalle</th>
                </tr>
              </thead>
              <tbody>
                {filteredAudit.map((a) => (
                    <tr key={a.id}>
                      <td className="audit-time">{timeAgo(a.when)}</td>
                      <td className="audit-who">{a.who}</td>
                      <td>
                        <span className="audit-action-badge" data-action={a.action}>
                          {ACTION_LABEL[a.action] ?? a.action}
                        </span>
                      </td>
                      <td className="audit-target">{a.target || "—"}</td>
                      <td className="audit-detail">{a.detail || "—"}</td>
                    </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Log de ingesta ── */}
      {tab === "ingestion" && (
        <div className="admin-panel">
          <p className="admin-section-desc">
            Historial de publicaciones al bucket — cada fila es un documento enviado al chatbot.
          </p>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Cuándo</th>
                  <th>Editor</th>
                  <th>Documento (slug)</th>
                  <th>Detalle</th>
                </tr>
              </thead>
              <tbody>
                {ingestionLogs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="audit-empty">Sin publicaciones todavía.</td>
                  </tr>
                ) : (
                  ingestionLogs.map((a) => (
                    <tr key={a.id}>
                      <td className="audit-time">{timeAgo(a.when)}</td>
                      <td className="audit-who">{a.who}</td>
                      <td className="audit-target">{a.target || "—"}</td>
                      <td className="audit-detail">{a.detail || "—"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </main>
  );
}
