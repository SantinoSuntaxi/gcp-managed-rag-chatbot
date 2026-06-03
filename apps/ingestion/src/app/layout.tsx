import Link from "next/link";
import { auth, signOut } from "@/auth";
import "./globals.css";

export const metadata = { title: "KB Ingesta · Telco", description: "Plataforma de gestión de contenido para el chatbot" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const isAdmin = session?.user?.role === "ADMIN";
  const initial = (session?.user?.email?.[0] ?? "U").toUpperCase();

  return (
    <html lang="es">
      <body>
        {session?.user && (
          <nav className="nav">
            {/* Brand */}
            <Link href="/documents" className="nav-brand">
              <span className="nav-brand-icon">K</span>
              <span className="nav-brand-name">KB Telco</span>
            </Link>

            {/* Links */}
            <div className="nav-links">
              <Link href="/documents" className="nav-link">
                📄 Documentos
              </Link>
              {isAdmin && (
                <Link href="/admin" className="nav-link">
                  ⚙️ Administración
                </Link>
              )}
            </div>

            {/* User */}
            <div className="nav-user">
              <div className="nav-user-info">
                <span className="nav-user-email">{session.user.email}</span>
                <span className="nav-user-role">{session.user.role}</span>
              </div>
              <div className="nav-avatar">{initial}</div>
              <form
                action={async () => {
                  "use server";
                  await signOut({ redirectTo: "/login" });
                }}
              >
                <button type="submit" className="btn btn-ghost btn-sm">
                  Salir
                </button>
              </form>
            </div>
          </nav>
        )}

        <div className="page-wrap">{children}</div>
      </body>
    </html>
  );
}
