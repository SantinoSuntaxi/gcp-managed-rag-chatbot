import Link from "next/link";
import { auth, signOut } from "@/auth";

export const metadata = { title: "Ingesta KB Telco" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  const isAdmin = session?.user?.role === "ADMIN";

  return (
    <html lang="es">
      <body style={{ fontFamily: "system-ui", margin: 0 }}>
        {session?.user && (
          <nav
            style={{
              display: "flex",
              gap: 16,
              alignItems: "center",
              padding: "10px 20px",
              borderBottom: "1px solid #eee",
            }}
          >
            <Link href="/documents">Documentos</Link>
            {isAdmin && <Link href="/admin">Administración</Link>}
            <span style={{ marginLeft: "auto", fontSize: 14, color: "#555" }}>
              {session.user.email} · {session.user.role}
            </span>
            <form
              action={async () => {
                "use server";
                await signOut({ redirectTo: "/login" });
              }}
            >
              <button type="submit">Salir</button>
            </form>
          </nav>
        )}
        {children}
      </body>
    </html>
  );
}
