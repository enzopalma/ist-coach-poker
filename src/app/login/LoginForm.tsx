"use client";

import React, { useActionState, useCallback, useState } from "react";
import { motion, useMotionValue, useSpring } from "framer-motion";
import { Eye, EyeOff, Lock, Mail, ArrowRight, ShieldCheck, KeyRound } from "lucide-react";
import IstanbulBackdrop from "@/components/scene/IstanbulBackdrop";
import { IST_COORDINATES, IST_SPRING } from "@/components/scene/sceneConfig";
import {
  AuthActionState,
  loginAction,
  requestPasswordResetAction,
} from "./actions";

interface LoginFormProps {
  nextPath: string;
  configError?: boolean;
  callbackError?: boolean;
}

const INITIAL_STATE: AuthActionState = {};

export default function LoginForm({
  nextPath,
  configError = false,
  callbackError = false,
}: LoginFormProps) {
  const [mode, setMode] = useState<"login" | "reset">("login");
  const [showPassword, setShowPassword] = useState(false);

  const [loginState, loginFormAction, isLoginPending] = useActionState(
    loginAction,
    INITIAL_STATE
  );
  const [resetState, resetFormAction, isResetPending] = useActionState(
    requestPasswordResetAction,
    INITIAL_STATE
  );

  const rawMouseX = useMotionValue(0);
  const rawMouseY = useMotionValue(0);
  const smoothMouseX = useSpring(rawMouseX, { stiffness: 70, damping: 24, mass: 0.6 });
  const smoothMouseY = useSpring(rawMouseY, { stiffness: 70, damping: 24, mass: 0.6 });

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      rawMouseX.set(Math.max(-1, Math.min(1, nx)));
      rawMouseY.set(Math.max(-1, Math.min(1, ny)));
    },
    [rawMouseX, rawMouseY]
  );

  return (
    <div
      onPointerMove={handlePointerMove}
      className="relative h-screen w-screen overflow-hidden bg-[#0d1117] text-[#ece7dd] flex items-center justify-center p-4"
    >
      <IstanbulBackdrop
        mouseX={smoothMouseX}
        mouseY={smoothMouseY}
        isDimmed={false}
        isSessionLive={false}
      />

      {/* Centered Architectural Access Plate */}
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ ...IST_SPRING, delay: 0.18 }}
        className="relative z-20 w-full max-w-[410px] rounded-2xl border border-[#ece7dd]/14 bg-[#151b23]/95 p-6 sm:p-7 shadow-[0_28px_70px_rgba(0,0,0,0.65)]"
      >
        {/* Copper top hairline & corner registration ticks */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-[#d4943a]/80 to-transparent"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-px -left-px h-3 w-3 border-t border-l border-[#d4943a]/80"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-px -right-px h-3 w-3 border-t border-r border-[#d4943a]/80"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-px -left-px h-3 w-3 border-b border-l border-[#d4943a]/40"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-px -right-px h-3 w-3 border-b border-r border-[#d4943a]/40"
        />

        {/* Monogram Header */}
        <div className="flex items-center justify-between gap-3 pb-5 border-b border-[#ece7dd]/10">
          <div className="flex items-center gap-3">
            <svg
              width="34"
              height="34"
              viewBox="0 0 36 36"
              aria-label="IST Monogram"
              className="shrink-0"
            >
              <rect
                x="1"
                y="1"
                width="34"
                height="34"
                rx="6"
                fill="#0d1117"
                stroke="#d4943a"
                strokeOpacity="0.55"
                strokeWidth="1"
              />
              <path
                d="M 18 7 A 9 9 0 1 0 25 22 A 7 7 0 1 1 18 7 Z"
                fill="#ece7dd"
                fillOpacity="0.88"
              />
              <path
                d="M 7 26 Q 18 19, 29 26"
                fill="none"
                stroke="#d4943a"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-lg font-bold tracking-[0.22em] text-[#ece7dd]">
                  IST
                </span>
                <span className="rounded border border-[#d4943a]/40 bg-[#d4943a]/12 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-[#e3ad5e]">
                  Privado
                </span>
              </div>
              <p className="font-mono text-[10px] tracking-[0.1em] text-[#ece7dd]/45">
                {IST_COORDINATES}
              </p>
            </div>
          </div>

          <ShieldCheck className="h-5 w-5 text-[#2e8b8b]" aria-hidden="true" />
        </div>

        {/* Alerts */}
        {configError && (
          <div className="mt-4 rounded-lg border border-[#d4943a]/45 bg-[#d4943a]/10 px-3.5 py-2.5 text-xs text-[#ecc488]">
            Falta configurar{" "}
            <code className="font-mono text-[11px]">NEXT_PUBLIC_SUPABASE_URL</code> y{" "}
            <code className="font-mono text-[11px]">
              NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
            </code>{" "}
            en el entorno del servidor.
          </div>
        )}

        {callbackError && (
          <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            El enlace de acceso o recuperación venció o ya fue utilizado. Solicitá uno nuevo.
          </div>
        )}

        {mode === "login" ? (
          <form action={loginFormAction} className="mt-5 space-y-4">
            <input type="hidden" name="next" value={nextPath} />

            <div>
              <h1 className="text-base font-semibold text-[#ece7dd]">
                Iniciar sesión
              </h1>
              <p className="mt-0.5 text-xs text-[#ece7dd]/55">
                Acceso exclusivo para cuentas autorizadas de IST Coach Poker.
              </p>
            </div>

            {loginState.error && (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
              >
                {loginState.error}
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="email"
                className="block font-mono text-[10px] uppercase tracking-[0.14em] text-[#ece7dd]/60"
              >
                Correo electrónico
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#ece7dd]/35" />
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="jugador@istpoker.com"
                  className="w-full rounded-lg border border-[#ece7dd]/14 bg-[#0d1117] py-2.5 pl-9 pr-3 text-sm text-[#ece7dd] placeholder:text-[#ece7dd]/25 focus:border-[#d4943a]/75 focus:outline-none transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="password"
                  className="block font-mono text-[10px] uppercase tracking-[0.14em] text-[#ece7dd]/60"
                >
                  Contraseña
                </label>
                <button
                  type="button"
                  onClick={() => setMode("reset")}
                  className="text-[11px] text-[#d4943a]/85 hover:text-[#e3ad5e] transition-colors"
                >
                  ¿Olvidaste tu clave?
                </button>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#ece7dd]/35" />
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  placeholder="••••••••••••"
                  className="w-full rounded-lg border border-[#ece7dd]/14 bg-[#0d1117] py-2.5 pl-9 pr-10 text-sm text-[#ece7dd] placeholder:text-[#ece7dd]/25 focus:border-[#d4943a]/75 focus:outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#ece7dd]/40 hover:text-[#ece7dd]/80"
                  aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoginPending}
              className="group mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-[#d4943a]/70 bg-[#d4943a] px-4 py-2.5 text-sm font-semibold text-[#0d1117] transition-colors hover:bg-[#dfa24b] disabled:opacity-60"
            >
              <span>{isLoginPending ? "Verificando acceso..." : "Entrar a IST"}</span>
              <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5" />
            </button>
          </form>
        ) : (
          <form action={resetFormAction} className="mt-5 space-y-4">
            <div>
              <h1 className="text-base font-semibold text-[#ece7dd] flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#d4943a]" />
                <span>Recuperar contraseña</span>
              </h1>
              <p className="mt-0.5 text-xs text-[#ece7dd]/55">
                Te enviaremos un enlace seguro a tu correo autorizado para definir una nueva clave.
              </p>
            </div>

            {resetState.error && (
              <div
                role="alert"
                className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
              >
                {resetState.error}
              </div>
            )}

            {resetState.success && (
              <div
                role="status"
                className="rounded-lg border border-[#2e8b8b]/50 bg-[#2e8b8b]/12 px-3.5 py-2.5 text-xs text-[#8fe0e0]"
              >
                {resetState.success}
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="reset-email"
                className="block font-mono text-[10px] uppercase tracking-[0.14em] text-[#ece7dd]/60"
              >
                Correo electrónico
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#ece7dd]/35" />
                <input
                  id="reset-email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="jugador@istpoker.com"
                  className="w-full rounded-lg border border-[#ece7dd]/14 bg-[#0d1117] py-2.5 pl-9 pr-3 text-sm text-[#ece7dd] placeholder:text-[#ece7dd]/25 focus:border-[#d4943a]/75 focus:outline-none transition-colors"
                />
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setMode("login")}
                className="rounded-lg border border-[#ece7dd]/15 bg-[#0d1117] px-3.5 py-2.5 text-xs font-medium text-[#ece7dd]/75 hover:border-[#ece7dd]/35 hover:text-[#ece7dd] transition-colors"
              >
                Volver
              </button>
              <button
                type="submit"
                disabled={isResetPending}
                className="flex-1 rounded-lg border border-[#d4943a]/70 bg-[#d4943a] px-4 py-2.5 text-xs font-semibold text-[#0d1117] transition-colors hover:bg-[#dfa24b] disabled:opacity-60"
              >
                {isResetPending ? "Enviando enlace..." : "Enviar enlace de recuperación"}
              </button>
            </div>
          </form>
        )}

        {/* Footer note */}
        <div className="mt-5 pt-4 border-t border-[#ece7dd]/8 flex items-center justify-between font-mono text-[10px] text-[#ece7dd]/40">
          <span>SIN REGISTRO PÚBLICO</span>
          <span>SUPABASE AUTH · SSR</span>
        </div>
      </motion.div>
    </div>
  );
}
