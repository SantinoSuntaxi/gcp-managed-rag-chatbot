"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createUser, updateUser } from "@/lib/actions/admin";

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

export function AdminClient({ users, audits }: { users: UserRow[]; audits: AuditRow[] }) {
  const router = useRouter();
  const [form, setForm] = useState({ email: "", name: "", password: "", role: "EDITOR" as const });
  const [msg, setMsg] = useState("");

  async function onCreate(e: React.FormEvent) {
    e.preventDefault();
    const res = await createUser(form);
    setMsg(res.ok ? "Usuario creado ✔" : `Error: ${res.error}`);
    if (res.ok) {
      setForm({ email: "", name: "", password: "", role: "EDITOR" });
      router.refresh();
    }
  }

  async function toggle(u: UserRow, patch: Partial<Pick<UserRow, "active" | "role">>) {
    const res = await updateUser({ userId: u.id, ...patch });
    setMsg(res.ok ? "Actualizado ✔" : `Error: ${res.error}`);
    router.refresh();
  }

  return (
    <main style={{ maxWidth: 1000, margin: "1.5rem auto", padding: "0 1rem" }}>
      <h1>Administración</h1>

      <section>
        <h2>Usuarios</h2>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
          <thead>
            <tr style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>
              <th>Correo</th>
              <th>Nombre</th>
              <th>Rol</th>
              <th>Activo</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} style={{ borderBottom: "1px solid #f0f0f0" }}>
                <td>{u.email}</td>
                <td>{u.name}</td>
                <td>{u.role}</td>
                <td>{u.active ? "sí" : "no"}</td>
                <td style={{ display: "flex", gap: 8 }}>
                  <button onClick={() => toggle(u, { role: u.role === "ADMIN" ? "EDITOR" : "ADMIN" })}>
                    {u.role === "ADMIN" ? "→ Editor" : "→ Admin"}
                  </button>
                  <button onClick={() => toggle(u, { active: !u.active })}>
                    {u.active ? "Desactivar" : "Activar"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <h3>Crear usuario</h3>
        <form onSubmit={onCreate} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input
            placeholder="correo"
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            required
          />
          <input
            placeholder="nombre"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
          />
          <input
            placeholder="contraseña (8+)"
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            required
          />
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as "EDITOR" })}>
            <option value="EDITOR">EDITOR</option>
            <option value="ADMIN">ADMIN</option>
          </select>
          <button type="submit">Crear</button>
        </form>
        {msg && <p>{msg}</p>}
      </section>

      <section style={{ marginTop: 32 }}>
        <h2>Auditoría (últimos 100 eventos)</h2>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ textAlign: "left", borderBottom: "1px solid #ddd" }}>
              <th>Cuándo</th>
              <th>Quién</th>
              <th>Acción</th>
              <th>Objetivo</th>
              <th>Detalle</th>
            </tr>
          </thead>
          <tbody>
            {audits.map((a) => (
              <tr key={a.id} style={{ borderBottom: "1px solid #f7f7f7" }}>
                <td>{new Date(a.when).toLocaleString()}</td>
                <td>{a.who}</td>
                <td>{a.action}</td>
                <td>{a.target}</td>
                <td>
                  <code>{a.detail}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
