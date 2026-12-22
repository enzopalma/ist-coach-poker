"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { useMotionValue, useSpring } from "framer-motion";
import { Lock, CheckCircle2, ArrowRight } from "lucide-react";
import IstanbulBackdrop from "@/components/scene/IstanbulBackdrop";
import { createClient } from "@/lib/supabase/client";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  const mouseX = useSpring(useMotionValue(0));
  const mouseY = useSpring(useMotionValue(0));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("La nueva contraseña debe tener al menos 8 caracteres.");
      return;
    }
    if (password !== confirm) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) {
        setError(
          updateError.message ||
            "No se pudo actualizar la contraseña. Abrí nuevamente el enlace desde tu correo."
        );
        return;
      }

      setDone(true);
      setTimeout(() => {
        router.push("/");
        router.refresh();
      }, 1200);
    } catch {
      setError("Error inesperado al actualizar tu contraseña.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0d1117] text-[#ece7dd] flex items-center justify-center p-4">
      <IstanbulBackdrop
        mouseX={mouseX}
        mouseY={mouseY}
        isDimmed={false}
        isSessionLive={false}
      />

      <div className="relative z-20 w-full max-w-[400px] rounded-2xl border border-[#ece7dd]/14 bg-[#151b23]/95 p-6 shadow-[0_28px_70px_rgba(0,0,0,0.65)]">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-[#d4943a]/80 to-transparent"
        />

        <span className="font-mono text-[10px] tracking-[0.18em] text-[#d4943a] uppercase">
          IST · SEGURIDAD DE CUENTA
        </span>
        <h1 className="mt-1 text-lg font-semibold text-[#ece7dd]">
          Definir nueva contraseña
        </h1>
        <p className="mt-1 text-xs text-[#ece7dd]/55">
          Elegí una contraseña segura de al menos 8 caracteres para tu cuenta de IST.
        </p>

        {done ? (
          <div className="mt-5 rounded-lg border border-[#2e8b8b]/50 bg-[#2e8b8b]/12 p-4 flex items-center gap-3 text-xs text-[#8fe0e0]">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-[#2e8b8b]" />
            <span>Contraseña actualizada. Ingresando a IST...</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
              >
                {error}
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="new-password"
                className="block font-mono text-[10px] uppercase tracking-[0.14em] text-[#ece7dd]/60"
              >
                Nueva contraseña
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#ece7dd]/35" />
                <input
                  id="new-password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 8 caracteres"
                  className="w-full rounded-lg border border-[#ece7dd]/14 bg-[#0d1117] py-2.5 pl-9 pr-3 text-sm text-[#ece7dd] placeholder:text-[#ece7dd]/25 focus:border-[#d4943a]/75 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="confirm-password"
                className="block font-mono text-[10px] uppercase tracking-[0.14em] text-[#ece7dd]/60"
              >
                Confirmar contraseña
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#ece7dd]/35" />
                <input
                  id="confirm-password"
                  type="password"
                  required
                  minLength={8}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="Repetí tu contraseña"
                  className="w-full rounded-lg border border-[#ece7dd]/14 bg-[#0d1117] py-2.5 pl-9 pr-3 text-sm text-[#ece7dd] placeholder:text-[#ece7dd]/25 focus:border-[#d4943a]/75 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#d4943a]/70 bg-[#d4943a] px-4 py-2.5 text-sm font-semibold text-[#0d1117] transition-colors hover:bg-[#dfa24b] disabled:opacity-60"
            >
              <span>{loading ? "Guardando..." : "Guardar contraseña"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
