"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { fetchCurrentUser } from "@/lib/client-auth";
import { ThemeToggle } from "@/components/ThemeToggle";

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginMode, setLoginMode] = useState<"password" | "magic-link">("password");
  const [nextPath, setNextPath] = useState<string>("/");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    const modeParam = searchParams.get("mode");
    const emailParam = searchParams.get("email");
    const nextParam = searchParams.get("next");
    if (modeParam === "creator" || modeParam === "magic-link") {
      setLoginMode("magic-link");
    }
    if (emailParam) {
      setEmail(emailParam);
    }
    if (nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//")) {
      setNextPath(nextParam);
    }

    const errCode = searchParams.get("error");
    if (errCode === "expired_link" || errCode === "invalid_link") {
      setMessage({
        type: "error",
        text: "Este link de acesso é inválido ou já expirou. Solicite um novo link abaixo.",
      });
    } else if (errCode === "rate_limit") {
      setMessage({
        type: "error",
        text: "Muitas tentativas. Aguarde um minuto e tente novamente.",
      });
    }
  }, [searchParams]);

  useEffect(() => {
    const checkUser = async () => {
      const user = await fetchCurrentUser();
      if (user) {
        const nextParam = searchParams.get("next");
        const dest =
          nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//")
            ? nextParam
            : "/";
        router.push(dest);
      }
    };
    checkUser();
  }, [router, searchParams]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);

    try {
      if (loginMode === "password") {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.detail || "Credenciais inválidas.");
        }

        setMessage({ type: "success", text: "Login efetuado com sucesso! Redirecionando..." });
        setTimeout(() => {
          router.push(nextPath || "/");
          router.refresh();
        }, 800);
      } else {
        const res = await fetch("/api/auth/magic-link", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, next: nextPath }),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.detail || "Falha ao enviar o link de acesso.");
        }

        setMessage({
          type: "success",
          text:
            data.message ||
            "Link de acesso enviado! Verifique sua caixa de entrada de e-mail.",
        });
      }
    } catch (err: any) {
      console.error("Authentication error:", err);
      setMessage({
        type: "error",
        text: err.message || "Ocorreu um erro ao tentar efetuar login. Verifique suas credenciais.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#111622] nebula-gradient flex flex-col justify-center items-center px-4 font-sans relative overflow-hidden">
      <div className="absolute top-4 left-4 right-4 flex justify-between items-center z-20 max-w-4xl mx-auto w-full px-2">
        <button
          onClick={() => router.push("/")}
          className="text-xs font-semibold text-gray-400 hover:text-white transition-colors cursor-pointer flex items-center gap-1.5 bg-[#1A1D29]/60 hover:bg-[#1A1D29] border border-gray-800 px-3 py-1.5 rounded-full"
        >
          ← Voltar ao Portal
        </button>
        <ThemeToggle variant="header" />
      </div>

      <div className="absolute top-1/4 left-1/4 h-72 w-72 bg-purple-500/10 rounded-full blur-3xl"></div>
      <div className="absolute bottom-1/4 right-1/4 h-72 w-72 bg-yellow-500/5 rounded-full blur-3xl"></div>

      <div className="max-w-md w-full bg-[#1A1D29]/90 border border-[#E2B042]/20 p-8 rounded-2xl shadow-[0_10px_30px_rgba(0,0,0,0.5)] backdrop-blur-md relative z-10 space-y-6">
        <div className="text-center space-y-2">
          <img
            src="/logo.png"
            alt="Cosmo Alma TV Logo"
            className="h-12 w-12 mx-auto object-contain rounded-full border border-[#E2B042]/30 p-0.5 bg-[#111622] shadow-[0_0_15px_rgba(226,176,66,0.3)] animate-pulse"
          />
          <h1 className="text-2xl font-bold tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-white via-[#E2B042] to-purple-400 font-[family-name:var(--font-josefin-sans)]">
            COSMO ALMA TV
          </h1>
          <p className="text-[10px] uppercase tracking-[0.25em] text-[#E2B042]">Portal Egrégora</p>
        </div>

        <div className="flex bg-[#111622] p-1 rounded-lg border border-gray-800">
          <button
            type="button"
            onClick={() => {
              setLoginMode("password");
              setMessage(null);
            }}
            className={`flex-1 py-2 rounded-md text-xs font-semibold tracking-wider transition-all duration-200 cursor-pointer ${
              loginMode === "password"
                ? "bg-[#E2B042] text-black shadow-md font-bold"
                : "text-gray-400 hover:text-white"
            }`}
          >
            🔑 GESTÃO (SENHA)
          </button>
          <button
            type="button"
            onClick={() => {
              setLoginMode("magic-link");
              setMessage(null);
            }}
            className={`flex-1 py-2 rounded-md text-xs font-semibold tracking-wider transition-all duration-200 cursor-pointer ${
              loginMode === "magic-link"
                ? "bg-[#E2B042] text-black shadow-md font-bold"
                : "text-gray-400 hover:text-white"
            }`}
          >
            🧘 CRIADOR (EMAIL)
          </button>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div className="space-y-1">
            <label className="block text-[10px] uppercase tracking-wider text-gray-400 font-semibold">
              Endereço de E-mail
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              placeholder="seuemail@exemplo.com"
              className="w-full bg-[#111622] border border-gray-800 rounded-lg p-3 text-sm focus:border-[#E2B042] focus:outline-none text-white transition-colors"
            />
          </div>

          {loginMode === "password" && (
            <div className="space-y-1">
              <label className="block text-[10px] uppercase tracking-wider text-gray-400 font-semibold">
                Senha
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                placeholder="••••••••"
                className="w-full bg-[#111622] border border-gray-800 rounded-lg p-3 text-sm focus:border-[#E2B042] focus:outline-none text-white transition-colors"
              />
            </div>
          )}

          {message && (
            <div
              className={`p-3 rounded-lg text-xs leading-relaxed ${
                message.type === "success"
                  ? "bg-green-950/60 border border-green-800/80 text-green-300"
                  : "bg-red-950/60 border border-red-800/80 text-red-300"
              }`}
            >
              {message.text}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-[#E2B042] hover:bg-[#D69E2E] disabled:opacity-50 text-black font-bold rounded-lg text-xs tracking-wider uppercase transition-all shadow-[0_4px_12px_rgba(226,176,66,0.2)] cursor-pointer"
          >
            {loading
              ? "Processando..."
              : loginMode === "password"
              ? "Entrar no Painel"
              : "Enviar Link de Acesso"}
          </button>
        </form>

        <div className="text-center">
          <button
            type="button"
            onClick={() => router.push("/")}
            className="text-[10px] uppercase tracking-wider text-gray-500 hover:text-gray-400 transition-colors"
          >
            ← Voltar para Onboarding Público
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Login() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#111622]" />}>
      <LoginContent />
    </Suspense>
  );
}
