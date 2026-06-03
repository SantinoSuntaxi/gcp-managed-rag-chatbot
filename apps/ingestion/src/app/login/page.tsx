"use client";

import { signIn } from "next-auth/react";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    const res = await signIn("credentials", { email, password, redirect: false });
    setLoading(false);
    if (res?.error) {
      setError("Correo o contraseña incorrectos");
    } else {
      router.push("/documents");
      router.refresh();
    }
  }

  return (
    <div className="login-bg">
      <div className="login-card">
        {/* Brand */}
        <div className="login-brand">
          <div className="login-icon">K</div>
          <div>
            <h1 className="login-title">KB Ingesta</h1>
            <p className="login-subtitle">Plataforma de contenido · Telco</p>
          </div>
        </div>

        {/* Form */}
        <form className="login-form" onSubmit={onSubmit}>
          <div>
            <label className="label" htmlFor="email">Correo electrónico</label>
            <input
              id="email"
              className="input"
              type="email"
              placeholder="usuario@telco.com.ec"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </div>

          <div>
            <label className="label" htmlFor="password">Contraseña</label>
            <input
              id="password"
              className="input"
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>

          {error && (
            <div className="alert alert-error" role="alert">
              ⚠️ {error}
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary btn-lg btn-full"
            disabled={loading}
          >
            {loading ? "Verificando…" : "Iniciar sesión"}
          </button>
        </form>

        <p className="text-footer">
          Acceso restringido · Solo personal autorizado
        </p>
      </div>
    </div>
  );
}
