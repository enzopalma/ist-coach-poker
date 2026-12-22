"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  TrendingUp,
  AlertOctagon,
  ArrowUpRight,
  ArrowDownRight,
  Shield,
  CheckCircle2,
  Edit2,
  Check,
  X,
  Plus,
  Trash2,
  RotateCw,
  Target,
  SlidersHorizontal,
} from "lucide-react";

interface StakeConfig {
  id: string;
  name: string;
  bbValue: number; // en USD (1 caja 100bb = bbValue * 100)
  moveDownBuyins: number; // cajas para bajar de nivel
  minBuyins: number; // cajas de banca mínima/cómoda
  shotTakeBuyins: number; // cajas de este nivel para tomar shot al siguiente
}

type RuleTone = "emerald" | "rose" | "amber" | "indigo";

interface BankrollRule {
  id: string;
  title: string;
  description: string;
  tone: RuleTone;
}

interface PersistedBankrollState {
  currentStakeId: string;
  bankrollUsd: number;
  customGoalUsd: number | null;
  customGoalLabel: string;
  stakes: StakeConfig[];
  rules: BankrollRule[];
}

const DEFAULT_STAKES: StakeConfig[] = [
  { id: "NL2", name: "NL2", bbValue: 0.02, moveDownBuyins: 25, minBuyins: 35, shotTakeBuyins: 50 },
  { id: "NL5", name: "NL5", bbValue: 0.05, moveDownBuyins: 25, minBuyins: 35, shotTakeBuyins: 50 },
  { id: "NL10", name: "NL10", bbValue: 0.1, moveDownBuyins: 25, minBuyins: 35, shotTakeBuyins: 50 },
  { id: "NL25", name: "NL25", bbValue: 0.25, moveDownBuyins: 25, minBuyins: 35, shotTakeBuyins: 50 },
  { id: "NL50", name: "NL50", bbValue: 0.5, moveDownBuyins: 30, minBuyins: 40, shotTakeBuyins: 60 },
  { id: "NL100", name: "NL100", bbValue: 1.0, moveDownBuyins: 30, minBuyins: 40, shotTakeBuyins: 60 },
];

const DEFAULT_RULES: BankrollRule[] = [
  {
    id: "rule-shot",
    title: "Regla de Subida (Shot-Taking)",
    description:
      "Al alcanzar tu meta de cajas para shot, tomá un tiro controlado de 4 a 5 cajas en el nivel superior. Si las perdés, bajás de inmediato sin culpa.",
    tone: "emerald",
  },
  {
    id: "rule-down",
    title: "Regla de Bajada (Stop-Loss de Nivel)",
    description:
      "Si tu banca cae por debajo de tu piso de stop-loss, bajá de límite de inmediato. Bajar de nivel no es fracaso: es supervivencia y protección de capital.",
    tone: "rose",
  },
];

const STORAGE_KEY_V2 = "ist-coach-bankroll-v2";
const STORAGE_KEY_V1 = "ist-coach-bankroll-v1";

function formatUsd(value: number): string {
  const abs = Math.abs(value);
  const formatted =
    abs >= 100 || Number.isInteger(value)
      ? value.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })
      : value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `$${formatted}`;
}

function formatBlindsLabel(bbValue: number): string {
  const sb = bbValue / 2;
  const fmt = (n: number) =>
    n < 1 ? `$${n.toFixed(2)}` : Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`;
  return `${fmt(sb)} / ${fmt(bbValue)}`;
}

function sanitizePositiveNumber(raw: string, fallback: number): number {
  const parsed = Number(raw.replace(",", "."));
  if (Number.isNaN(parsed) || parsed <= 0) return fallback;
  return parsed;
}

export default function BankrollTracker() {
  const [stakes, setStakes] = useState<StakeConfig[]>(DEFAULT_STAKES);
  const [rules, setRules] = useState<BankrollRule[]>(DEFAULT_RULES);
  const [currentStakeId, setCurrentStakeId] = useState<string>("NL10");
  const [bankrollUsd, setBankrollUsd] = useState<number>(450);
  const [bankrollInput, setBankrollInput] = useState<string>("450");
  const [customGoalUsd, setCustomGoalUsd] = useState<number | null>(null);
  const [customGoalLabel, setCustomGoalLabel] = useState<string>("");
  const [hydrated, setHydrated] = useState(false);

  // Ajuste rápido (+/- depósito, retiro o resultado de sesión)
  const [deltaInput, setDeltaInput] = useState<string>("");

  // Edición de la meta de progreso
  const [editingGoal, setEditingGoal] = useState(false);
  const [goalLabelDraft, setGoalLabelDraft] = useState("");
  const [goalUsdDraft, setGoalUsdDraft] = useState("");

  // Edición de tabla de niveles
  const [isEditingTable, setIsEditingTable] = useState(false);
  const [newStakeName, setNewStakeName] = useState("");
  const [newStakeBuyin, setNewStakeBuyin] = useState("16");
  const [newStakeDown, setNewStakeDown] = useState("25");
  const [newStakeMin, setNewStakeMin] = useState("35");
  const [newStakeShot, setNewStakeShot] = useState("50");
  const [showAddStakeForm, setShowAddStakeForm] = useState(false);

  // Edición de reglas
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleTitleDraft, setRuleTitleDraft] = useState("");
  const [ruleDescDraft, setRuleDescDraft] = useState("");
  const [ruleToneDraft, setRuleToneDraft] = useState<RuleTone>("emerald");
  const [showAddRuleForm, setShowAddRuleForm] = useState(false);
  const [newRuleTitle, setNewRuleTitle] = useState("");
  const [newRuleDesc, setNewRuleDesc] = useState("");
  const [newRuleTone, setNewRuleTone] = useState<RuleTone>("indigo");

  // Cargar desde localStorage (v2 o migración desde v1)
  useEffect(() => {
    try {
      const savedV2 = localStorage.getItem(STORAGE_KEY_V2);
      if (savedV2) {
        const parsed = JSON.parse(savedV2) as Partial<PersistedBankrollState>;
        if (Array.isArray(parsed.stakes) && parsed.stakes.length > 0) {
          setStakes(parsed.stakes);
        }
        if (Array.isArray(parsed.rules)) {
          setRules(parsed.rules);
        }
        if (typeof parsed.currentStakeId === "string") {
          setCurrentStakeId(parsed.currentStakeId);
        }
        if (typeof parsed.bankrollUsd === "number" && !Number.isNaN(parsed.bankrollUsd)) {
          setBankrollUsd(parsed.bankrollUsd);
          setBankrollInput(String(parsed.bankrollUsd));
        }
        if (typeof parsed.customGoalUsd === "number" && parsed.customGoalUsd > 0) {
          setCustomGoalUsd(parsed.customGoalUsd);
        }
        if (typeof parsed.customGoalLabel === "string") {
          setCustomGoalLabel(parsed.customGoalLabel);
        }
      } else {
        const savedV1 = localStorage.getItem(STORAGE_KEY_V1);
        if (savedV1) {
          const parsed = JSON.parse(savedV1);
          if (typeof parsed.currentStakeId === "string") {
            setCurrentStakeId(parsed.currentStakeId);
          }
          if (typeof parsed.bankrollUsd === "number" && !Number.isNaN(parsed.bankrollUsd)) {
            setBankrollUsd(parsed.bankrollUsd);
            setBankrollInput(String(parsed.bankrollUsd));
          }
        }
      }
    } catch {
      // Ignorar errores de almacenamiento
    } finally {
      setHydrated(true);
    }
  }, []);

  // Persistir automáticamente ante cualquier cambio
  useEffect(() => {
    if (!hydrated) return;
    const payload: PersistedBankrollState = {
      currentStakeId,
      bankrollUsd,
      customGoalUsd,
      customGoalLabel,
      stakes,
      rules,
    };
    try {
      localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(payload));
    } catch {
      // Ignorar errores de cuota
    }
  }, [hydrated, currentStakeId, bankrollUsd, customGoalUsd, customGoalLabel, stakes, rules]);

  // Ordenar stakes por valor de ciega para calcular correctamente nivel anterior y siguiente
  const sortedStakes = useMemo(
    () => [...stakes].sort((a, b) => a.bbValue - b.bbValue),
    [stakes]
  );

  const currentStake =
    sortedStakes.find((s) => s.id === currentStakeId) || sortedStakes[0] || DEFAULT_STAKES[2];
  const currentIndex = sortedStakes.findIndex((s) => s.id === currentStake.id);
  const nextStake =
    currentIndex >= 0 && currentIndex < sortedStakes.length - 1
      ? sortedStakes[currentIndex + 1]
      : null;
  const prevStake = currentIndex > 0 ? sortedStakes[currentIndex - 1] : null;

  const buyinUsd = currentStake.bbValue * 100;
  const buyinsCount = buyinUsd > 0 ? bankrollUsd / buyinUsd : 0;

  const moveDownUsd = currentStake.moveDownBuyins * buyinUsd;
  const minBankrollUsd = currentStake.minBuyins * buyinUsd;
  const defaultShotTargetUsd = currentStake.shotTakeBuyins * buyinUsd;

  const activeGoalUsd =
    customGoalUsd !== null && customGoalUsd > 0 ? customGoalUsd : defaultShotTargetUsd;
  const activeGoalLabel =
    customGoalLabel.trim() ||
    (nextStake
      ? `Meta para Shot en ${nextStake.name} (${formatBlindsLabel(nextStake.bbValue)})`
      : `Meta de Banca en ${currentStake.name}`);

  const progressToGoalPercent =
    activeGoalUsd > 0
      ? Math.min(100, Math.max(0, Math.round((bankrollUsd / activeGoalUsd) * 100)))
      : 0;
  const exactProgressPct =
    activeGoalUsd > 0 ? Math.max(0, (bankrollUsd / activeGoalUsd) * 100) : 0;
  const remainingToGoalUsd = activeGoalUsd - bankrollUsd;
  const remainingBuyinsCurrent = buyinUsd > 0 ? remainingToGoalUsd / buyinUsd : 0;

  const nextStakeBuyinUsd = nextStake ? nextStake.bbValue * 100 : null;
  const nextStakeBuyinsHave =
    nextStakeBuyinUsd && nextStakeBuyinUsd > 0 ? bankrollUsd / nextStakeBuyinUsd : null;

  // Posición relativa en la barra de salud del nivel actual (0 -> maxScale)
  const healthScaleMaxBuyins = Math.max(
    currentStake.shotTakeBuyins * 1.15,
    currentStake.minBuyins * 1.25,
    buyinsCount * 1.05,
    10
  );
  const moveDownMarkerPct = Math.min(100, (currentStake.moveDownBuyins / healthScaleMaxBuyins) * 100);
  const minMarkerPct = Math.min(100, (currentStake.minBuyins / healthScaleMaxBuyins) * 100);
  const shotMarkerPct = Math.min(100, (currentStake.shotTakeBuyins / healthScaleMaxBuyins) * 100);
  const currentHealthPct = Math.min(100, Math.max(0, (buyinsCount / healthScaleMaxBuyins) * 100));

  function updateBankrollAmount(nextAmount: number) {
    const safe = Math.max(0, Number(nextAmount.toFixed(2)));
    setBankrollUsd(safe);
    setBankrollInput(String(safe));
  }

  function handleBankrollInputChange(raw: string) {
    setBankrollInput(raw);
    if (raw.trim() === "") {
      setBankrollUsd(0);
      return;
    }
    const parsed = Number(raw.replace(",", "."));
    if (!Number.isNaN(parsed) && parsed >= 0) {
      setBankrollUsd(Number(parsed.toFixed(2)));
    }
  }

  function handleApplyDelta(e: React.FormEvent) {
    e.preventDefault();
    const parsed = Number(deltaInput.replace(",", "."));
    if (Number.isNaN(parsed) || parsed === 0) return;
    updateBankrollAmount(bankrollUsd + parsed);
    setDeltaInput("");
  }

  function updateStakeField(
    stakeId: string,
    field: keyof Omit<StakeConfig, "id">,
    value: string | number
  ) {
    setStakes((prev) =>
      prev.map((stk) => {
        if (stk.id !== stakeId) return stk;
        if (field === "name") {
          return { ...stk, name: String(value) };
        }
        const num = typeof value === "number" ? value : Number(String(value).replace(",", "."));
        if (Number.isNaN(num) || num <= 0) return stk;
        return { ...stk, [field]: num };
      })
    );
  }

  function handleAddStake(e: React.FormEvent) {
    e.preventDefault();
    const trimmedName = newStakeName.trim();
    const buyin = sanitizePositiveNumber(newStakeBuyin, 10);
    const down = Math.max(1, Math.round(sanitizePositiveNumber(newStakeDown, 25)));
    const min = Math.max(down, Math.round(sanitizePositiveNumber(newStakeMin, 35)));
    const shot = Math.max(min, Math.round(sanitizePositiveNumber(newStakeShot, 50)));
    const bbValue = Number((buyin / 100).toFixed(4));
    const finalName = trimmedName || `NL${Math.round(buyin)}`;
    const newId = `stake-${Date.now()}`;

    setStakes((prev) => [
      ...prev,
      {
        id: newId,
        name: finalName,
        bbValue,
        moveDownBuyins: down,
        minBuyins: min,
        shotTakeBuyins: shot,
      },
    ]);
    setNewStakeName("");
    setShowAddStakeForm(false);
  }

  function handleDeleteStake(id: string) {
    if (stakes.length <= 1) return;
    const remaining = stakes.filter((s) => s.id !== id);
    setStakes(remaining);
    if (currentStakeId === id && remaining.length > 0) {
      setCurrentStakeId(remaining[0].id);
    }
  }

  function openGoalEditor() {
    setGoalLabelDraft(activeGoalLabel);
    setGoalUsdDraft(String(Number(activeGoalUsd.toFixed(2))));
    setEditingGoal(true);
  }

  function saveGoalEditor(e: React.FormEvent) {
    e.preventDefault();
    const parsedUsd = Number(goalUsdDraft.replace(",", "."));
    if (!Number.isNaN(parsedUsd) && parsedUsd > 0) {
      setCustomGoalUsd(Number(parsedUsd.toFixed(2)));
    }
    setCustomGoalLabel(goalLabelDraft.trim());
    setEditingGoal(false);
  }

  function resetGoalToStakeDefault() {
    setCustomGoalUsd(null);
    setCustomGoalLabel("");
    setEditingGoal(false);
  }

  function startEditRule(rule: BankrollRule) {
    setEditingRuleId(rule.id);
    setRuleTitleDraft(rule.title);
    setRuleDescDraft(rule.description);
    setRuleToneDraft(rule.tone);
  }

  function saveEditRule(e: React.FormEvent) {
    e.preventDefault();
    if (!editingRuleId || !ruleTitleDraft.trim()) return;
    setRules((prev) =>
      prev.map((r) =>
        r.id === editingRuleId
          ? {
              ...r,
              title: ruleTitleDraft.trim(),
              description: ruleDescDraft.trim(),
              tone: ruleToneDraft,
            }
          : r
      )
    );
    setEditingRuleId(null);
  }

  function handleAddRule(e: React.FormEvent) {
    e.preventDefault();
    if (!newRuleTitle.trim()) return;
    setRules((prev) => [
      ...prev,
      {
        id: `rule-${Date.now()}`,
        title: newRuleTitle.trim(),
        description: newRuleDesc.trim(),
        tone: newRuleTone,
      },
    ]);
    setNewRuleTitle("");
    setNewRuleDesc("");
    setShowAddRuleForm(false);
  }

  function deleteRule(id: string) {
    setRules((prev) => prev.filter((r) => r.id !== id));
    if (editingRuleId === id) setEditingRuleId(null);
  }

  function handleRestoreDefaults() {
    if (
      window.confirm(
        "¿Restaurar los niveles y reglas de gestión de banca a los valores por defecto? (Tu saldo actual se mantendrá)"
      )
    ) {
      setStakes(DEFAULT_STAKES);
      setRules(DEFAULT_RULES);
      setCustomGoalUsd(null);
      setCustomGoalLabel("");
      if (!DEFAULT_STAKES.some((s) => s.id === currentStakeId)) {
        setCurrentStakeId("NL10");
      }
      setIsEditingTable(false);
      setEditingGoal(false);
      setEditingRuleId(null);
    }
  }

  const ruleToneClasses: Record<RuleTone, { title: string; border: string }> = {
    emerald: { title: "text-emerald-400", border: "border-emerald-500/25" },
    rose: { title: "text-rose-400", border: "border-rose-500/25" },
    amber: { title: "text-amber-400", border: "border-amber-500/25" },
    indigo: { title: "text-indigo-400", border: "border-indigo-500/25" },
  };

  return (
    <div className="w-full space-y-6">
      {/* Encabezado */}
      <div className="border-b border-slate-800 pb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">
            Gestión de Banca & Subida de Niveles
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Personalizá tus niveles, cantidades de cajas, metas y reglas según tu perfil de riesgo. Todo se guarda automáticamente.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRestoreDefaults}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[11px] text-slate-400 hover:text-slate-200 transition-colors"
          title="Restaurar niveles y reglas por defecto"
        >
          <RotateCw className="w-3.5 h-3.5" />
          <span>Restaurar base</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Panel de Configuración y Estado Actual (5 cols) */}
        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-white">Tu Banca Actual</span>
            <span className="text-[11px] font-mono text-slate-400">
              {currentStake.name} · {formatBlindsLabel(currentStake.bbValue)}
            </span>
          </div>

          <div className="space-y-3">
            <div>
              <label className="text-[11px] text-slate-400 block mb-1">
                Nivel que estás jugando
              </label>
              <select
                value={currentStake.id}
                onChange={(e) => {
                  setCurrentStakeId(e.target.value);
                  setCustomGoalUsd(null);
                  setCustomGoalLabel("");
                }}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500 font-semibold"
              >
                {sortedStakes.map((stk) => (
                  <option key={stk.id} value={stk.id}>
                    {stk.name} ({formatBlindsLabel(stk.bbValue)} · caja {formatUsd(stk.bbValue * 100)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-[11px] text-slate-400 block mb-1">
                Saldo Total de Banca ($ USD)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs text-slate-500 font-bold">$</span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={bankrollInput}
                  onChange={(e) => handleBankrollInputChange(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-7 pr-3 py-2 text-base text-white font-mono font-bold focus:outline-none focus:border-indigo-500"
                />
              </div>

              {/* Ajuste rápido de saldo (+/- ganancias, depósitos o retiros) */}
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {[-buyinUsd, +buyinUsd].map((delta, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => updateBankrollAmount(bankrollUsd + delta)}
                    className="px-2 py-1 rounded-md bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[10px] font-mono text-slate-300 hover:text-white transition-colors"
                    title={delta > 0 ? "Sumar 1 caja" : "Restar 1 caja"}
                  >
                    {delta > 0 ? `+1 caja (${formatUsd(delta)})` : `-1 caja (${formatUsd(Math.abs(delta))})`}
                  </button>
                ))}

                <form onSubmit={handleApplyDelta} className="flex-1 flex items-center gap-1 min-w-[120px]">
                  <input
                    type="number"
                    step="any"
                    value={deltaInput}
                    onChange={(e) => setDeltaInput(e.target.value)}
                    placeholder="+/- $ ajuste"
                    className="w-full bg-slate-950 border border-slate-800 focus:border-indigo-500 rounded-md px-2 py-1 text-[10px] font-mono text-white placeholder-slate-500 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!deltaInput.trim()}
                    className="px-2 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-[10px] font-semibold text-white shrink-0"
                  >
                    Aplicar
                  </button>
                </form>
              </div>
            </div>
          </div>

          {/* Tarjeta de Cajas Disponibles + Medidor de Salud del Nivel */}
          <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
            <div className="text-center space-y-1">
              <div className="text-xs text-slate-400 uppercase tracking-wider font-semibold">
                Cajas Disponibles en {currentStake.name}
              </div>
              <div
                className={`text-4xl font-black font-mono ${
                  buyinsCount < currentStake.moveDownBuyins
                    ? "text-rose-400"
                    : buyinsCount >= currentStake.shotTakeBuyins
                    ? "text-emerald-400"
                    : buyinsCount >= currentStake.minBuyins
                    ? "text-sky-400"
                    : "text-amber-400"
                }`}
              >
                {buyinsCount.toFixed(1)}{" "}
                <span className="text-sm font-normal text-slate-400">cajas (100bb)</span>
              </div>
              <p className="text-[11px] text-slate-500">
                Valor de caja: <strong>{formatUsd(buyinUsd)} USD</strong> (1 caja = 100bb).
              </p>
            </div>

            {/* Barra de salud visual del nivel actual con marcadores editables */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>Salud en {currentStake.name}</span>
                <span className="font-mono">
                  Stop-Loss: {currentStake.moveDownBuyins} · Mín: {currentStake.minBuyins} · Shot:{" "}
                  {currentStake.shotTakeBuyins}
                </span>
              </div>

              <div className="relative w-full h-3 rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 rounded-full ${
                    buyinsCount < currentStake.moveDownBuyins
                      ? "bg-gradient-to-r from-rose-600 to-rose-400"
                      : buyinsCount < currentStake.minBuyins
                      ? "bg-gradient-to-r from-amber-600 to-amber-400"
                      : buyinsCount < currentStake.shotTakeBuyins
                      ? "bg-gradient-to-r from-sky-600 to-indigo-400"
                      : "bg-gradient-to-r from-emerald-600 to-emerald-400"
                  }`}
                  style={{ width: `${currentHealthPct}%` }}
                />

                {/* Marcas de referencia (Stop-loss, Mínima, Shot) */}
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-rose-400/80"
                  style={{ left: `${moveDownMarkerPct}%` }}
                  title={`Bajar de nivel: ${currentStake.moveDownBuyins} cajas (${formatUsd(moveDownUsd)})`}
                />
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-amber-300/80"
                  style={{ left: `${minMarkerPct}%` }}
                  title={`Banca mínima: ${currentStake.minBuyins} cajas (${formatUsd(minBankrollUsd)})`}
                />
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-emerald-300/90"
                  style={{ left: `${shotMarkerPct}%` }}
                  title={`Meta Shot: ${currentStake.shotTakeBuyins} cajas (${formatUsd(defaultShotTargetUsd)})`}
                />
              </div>

              {/* Ajuste rápido inline de los 3 umbrales del nivel activo */}
              <div className="grid grid-cols-3 gap-1.5 pt-1">
                <label className="bg-slate-900/80 border border-slate-800 rounded-lg px-2 py-1 text-[10px]">
                  <span className="text-rose-400 block">Bajar (cajas)</span>
                  <input
                    type="number"
                    min={1}
                    value={currentStake.moveDownBuyins}
                    onChange={(e) =>
                      updateStakeField(currentStake.id, "moveDownBuyins", e.target.value)
                    }
                    className="w-full bg-transparent text-white font-mono font-bold text-xs focus:outline-none"
                  />
                </label>
                <label className="bg-slate-900/80 border border-slate-800 rounded-lg px-2 py-1 text-[10px]">
                  <span className="text-amber-300 block">Mínima (cajas)</span>
                  <input
                    type="number"
                    min={1}
                    value={currentStake.minBuyins}
                    onChange={(e) => updateStakeField(currentStake.id, "minBuyins", e.target.value)}
                    className="w-full bg-transparent text-white font-mono font-bold text-xs focus:outline-none"
                  />
                </label>
                <label className="bg-slate-900/80 border border-slate-800 rounded-lg px-2 py-1 text-[10px]">
                  <span className="text-emerald-400 block">Shot (cajas)</span>
                  <input
                    type="number"
                    min={1}
                    value={currentStake.shotTakeBuyins}
                    onChange={(e) => {
                      updateStakeField(currentStake.id, "shotTakeBuyins", e.target.value);
                      if (customGoalUsd !== null) setCustomGoalUsd(null);
                    }}
                    className="w-full bg-transparent text-white font-mono font-bold text-xs focus:outline-none"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Alertas de Salud de Banca (dinámicas según tus propios parámetros) */}
          {buyinsCount < currentStake.moveDownBuyins ? (
            <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-lg text-xs text-rose-300 flex items-start gap-2">
              <AlertOctagon className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <strong>Alerta Stop-Loss:</strong> Estás por debajo de tu piso de{" "}
                <strong>{currentStake.moveDownBuyins} cajas</strong> ({formatUsd(moveDownUsd)}) en{" "}
                {currentStake.name}.{" "}
                {prevStake && (
                  <span>
                    Se recomienda bajar a <strong>{prevStake.name}</strong> hasta recuperar margen.
                  </span>
                )}
              </div>
            </div>
          ) : buyinsCount >= currentStake.shotTakeBuyins ? (
            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-xs text-emerald-300 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <strong>Objetivo de Shot Alcanzado:</strong> Superás tu meta de{" "}
                <strong>{currentStake.shotTakeBuyins} cajas</strong> (
                {formatUsd(defaultShotTargetUsd)}).{" "}
                {nextStake
                  ? `Estás en condiciones de tomar un shot en ${nextStake.name}.`
                  : "Tu banca está muy sólida en tu nivel más alto."}
              </div>
            </div>
          ) : buyinsCount >= currentStake.minBuyins ? (
            <div className="p-3 bg-sky-500/10 border border-sky-500/30 rounded-lg text-xs text-sky-200 flex items-start gap-2">
              <Shield className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <div>
                <strong>Banca Cómoda ({currentStake.minBuyins} – {currentStake.shotTakeBuyins} cajas):</strong>{" "}
                Tenés respaldo suficiente para jugar {currentStake.name} con tranquilidad y seguir construyendo hacia tu meta de shot.
              </div>
            </div>
          ) : (
            <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg text-xs text-amber-300 flex items-start gap-2">
              <Shield className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <strong>Zona de Precaución ({currentStake.moveDownBuyins} – {currentStake.minBuyins} cajas):</strong>{" "}
                Estás por encima del stop-loss pero debajo de tu banca mínima recomendada. Mantené disciplina estricta.
              </div>
            </div>
          )}
        </div>

        {/* Panel de Progreso, Metas, Reglas y Tabla Editable (7 cols) */}
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-white">Plan de Escalada y Protección</span>
          </div>

          {/* BARRA DE PROGRESO PRINCIPAL (siempre visible y 100% editable) */}
          <div className="space-y-3 bg-slate-950 p-4 rounded-xl border border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-200 font-semibold flex items-center gap-1.5">
                {progressToGoalPercent >= 100 ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Target className="w-4 h-4 text-emerald-400" />
                )}
                <span>{activeGoalLabel}</span>
              </span>

              <div className="flex items-center gap-2">
                <span
                  className={`font-mono text-sm font-black ${
                    progressToGoalPercent >= 100 ? "text-emerald-400" : "text-indigo-300"
                  }`}
                >
                  {exactProgressPct.toFixed(1)}%
                </span>
                <button
                  type="button"
                  onClick={() => (editingGoal ? setEditingGoal(false) : openGoalEditor())}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-800 text-[10px] text-slate-300 hover:text-white transition-colors"
                >
                  <Edit2 className="w-3 h-3" />
                  <span>{editingGoal ? "Cerrar" : "Editar meta"}</span>
                </button>
              </div>
            </div>

            {editingGoal && (
              <form
                onSubmit={saveGoalEditor}
                className="bg-slate-900/90 border border-slate-800 rounded-lg p-3 space-y-2.5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">
                      Nombre de tu meta
                    </label>
                    <input
                      type="text"
                      value={goalLabelDraft}
                      onChange={(e) => setGoalLabelDraft(e.target.value)}
                      placeholder="Ej: Meta para Shot en NL25"
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">
                      Objetivo en $ USD
                    </label>
                    <input
                      type="number"
                      min={1}
                      step="any"
                      value={goalUsdDraft}
                      onChange={(e) => setGoalUsdDraft(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>

                {/* Atajos rápidos para fijar la meta según cajas del siguiente nivel */}
                {nextStake && nextStakeBuyinUsd && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="text-slate-400">Atajos {nextStake.name}:</span>
                    {[25, 30, 40, 50].map((cajas) => (
                      <button
                        key={cajas}
                        type="button"
                        onClick={() =>
                          setGoalUsdDraft(String(Number((nextStakeBuyinUsd * cajas).toFixed(2))))
                        }
                        className="px-2 py-0.5 rounded bg-slate-950 hover:bg-slate-800 border border-slate-800 font-mono text-slate-300 hover:text-white"
                      >
                        {cajas} cajas ({formatUsd(nextStakeBuyinUsd * cajas)})
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between pt-1">
                  {customGoalUsd !== null ? (
                    <button
                      type="button"
                      onClick={resetGoalToStakeDefault}
                      className="text-[10px] text-slate-400 hover:text-amber-300 transition-colors"
                    >
                      Volver a meta automática ({currentStake.shotTakeBuyins} cajas de {currentStake.name})
                    </button>
                  ) : (
                    <span className="text-[10px] text-slate-500">
                      Por defecto usa las cajas de Shot de {currentStake.name}
                    </span>
                  )}

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingGoal(false)}
                      className="px-2.5 py-1 rounded-md text-[11px] text-slate-400 hover:text-white"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-[11px] font-semibold text-white"
                    >
                      Guardar meta
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Barra visual con milestones de porcentaje */}
            <div className="space-y-1.5">
              <div className="relative w-full bg-slate-900 h-3.5 rounded-full overflow-hidden border border-slate-800">
                <div
                  className={`h-full transition-all duration-300 rounded-full ${
                    progressToGoalPercent >= 100
                      ? "bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-300"
                      : progressToGoalPercent >= 60
                      ? "bg-gradient-to-r from-indigo-500 via-sky-400 to-emerald-400"
                      : "bg-gradient-to-r from-indigo-600 to-sky-400"
                  }`}
                  style={{ width: `${progressToGoalPercent}%` }}
                />
                {/* Divisiones discretas 25% / 50% / 75% */}
                <div className="pointer-events-none absolute inset-y-0 left-1/4 w-px bg-slate-950/50" />
                <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-slate-950/50" />
                <div className="pointer-events-none absolute inset-y-0 left-3/4 w-px bg-slate-950/50" />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                <span className="text-slate-300">
                  Actual: <strong className="text-white">{formatUsd(bankrollUsd)}</strong>{" "}
                  <span className="text-slate-500">
                    ({buyinsCount.toFixed(1)} cajas de {currentStake.name}
                    {nextStake && nextStakeBuyinsHave !== null
                      ? ` · ${nextStakeBuyinsHave.toFixed(1)} de ${nextStake.name}`
                      : ""}
                    )
                  </span>
                </span>

                <span className="text-slate-300">
                  Objetivo: <strong className="text-emerald-400">{formatUsd(activeGoalUsd)}</strong>{" "}
                  <span className="text-slate-500">
                    ({buyinUsd > 0 ? (activeGoalUsd / buyinUsd).toFixed(1) : "0"} cajas de{" "}
                    {currentStake.name})
                  </span>
                </span>
              </div>

              <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-800/80">
                {remainingToGoalUsd > 0 ? (
                  <span className="text-slate-400 flex items-center gap-1">
                    <ArrowUpRight className="w-3.5 h-3.5 text-indigo-400" />
                    Te faltan{" "}
                    <strong className="text-white font-mono">
                      {formatUsd(remainingToGoalUsd)}
                    </strong>{" "}
                    (
                    <span className="font-mono text-indigo-300">
                      {remainingBuyinsCurrent.toFixed(1)} cajas
                    </span>{" "}
                    de {currentStake.name}) para completar la meta.
                  </span>
                ) : (
                  <span className="text-emerald-400 font-medium flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    ¡Meta alcanzada! Superás el objetivo por{" "}
                    <strong className="font-mono">
                      +{formatUsd(Math.abs(remainingToGoalUsd))}
                    </strong>
                    .
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Reglas Personales de Gestión de Banca (100% Editables) */}
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400 font-semibold uppercase tracking-wider text-[11px]">
                Tus Reglas de Gestión de Banca
              </span>
              <button
                type="button"
                onClick={() => setShowAddRuleForm((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] text-indigo-400 hover:text-indigo-300 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Agregar regla</span>
              </button>
            </div>

            {showAddRuleForm && (
              <form
                onSubmit={handleAddRule}
                className="bg-slate-950 border border-indigo-500/35 rounded-lg p-3 space-y-2"
              >
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newRuleTitle}
                    onChange={(e) => setNewRuleTitle(e.target.value)}
                    placeholder="Título de la regla (ej: Retiros mensuales)"
                    className="flex-1 min-w-[180px] bg-slate-900 border border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-indigo-500"
                  />
                  <select
                    value={newRuleTone}
                    onChange={(e) => setNewRuleTone(e.target.value as RuleTone)}
                    className="bg-slate-900 border border-slate-700 rounded-md px-2 py-1.5 text-xs text-white focus:outline-none"
                  >
                    <option value="emerald">Verde (Subida)</option>
                    <option value="rose">Rojo (Stop-Loss)</option>
                    <option value="amber">Ámbar (Alerta)</option>
                    <option value="indigo">Índigo (General)</option>
                  </select>
                </div>
                <textarea
                  rows={2}
                  value={newRuleDesc}
                  onChange={(e) => setNewRuleDesc(e.target.value)}
                  placeholder="Descripción de tu regla personal..."
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-indigo-500 resize-none"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddRuleForm(false)}
                    className="px-2.5 py-1 text-[11px] text-slate-400 hover:text-white"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={!newRuleTitle.trim()}
                    className="px-3 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-[11px] font-semibold text-white"
                  >
                    Guardar regla
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {rules.map((rule) => {
                const isEditing = editingRuleId === rule.id;
                const toneStyle = ruleToneClasses[rule.tone] || ruleToneClasses.indigo;

                if (isEditing) {
                  return (
                    <form
                      key={rule.id}
                      onSubmit={saveEditRule}
                      className="bg-slate-950 p-3 rounded-lg border border-indigo-500/45 space-y-2"
                    >
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={ruleTitleDraft}
                          onChange={(e) => setRuleTitleDraft(e.target.value)}
                          className="flex-1 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-indigo-500"
                        />
                        <select
                          value={ruleToneDraft}
                          onChange={(e) => setRuleToneDraft(e.target.value as RuleTone)}
                          className="bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-[10px] text-white"
                        >
                          <option value="emerald">Verde</option>
                          <option value="rose">Rojo</option>
                          <option value="amber">Ámbar</option>
                          <option value="indigo">Índigo</option>
                        </select>
                      </div>
                      <textarea
                        rows={3}
                        value={ruleDescDraft}
                        onChange={(e) => setRuleDescDraft(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-[11px] text-slate-200 focus:outline-none focus:border-indigo-500 resize-none"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingRuleId(null)}
                          className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400"
                          title="Cancelar"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="submit"
                          className="p-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white"
                          title="Guardar"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </form>
                  );
                }

                return (
                  <div
                    key={rule.id}
                    className={`group bg-slate-950 p-3 rounded-lg border ${toneStyle.border} space-y-1.5`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className={`font-semibold flex items-center gap-1 ${toneStyle.title}`}>
                        {rule.tone === "rose" ? (
                          <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{rule.title}</span>
                      </div>

                      <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100 transition-opacity shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditRule(rule)}
                          className="p-1 rounded text-slate-400 hover:text-indigo-400 hover:bg-slate-900"
                          title="Editar regla"
                        >
                          <Edit2 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteRule(rule.id)}
                          className="p-1 rounded text-slate-400 hover:text-rose-400 hover:bg-slate-900"
                          title="Eliminar regla"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <p className="text-slate-300 text-[11px] leading-relaxed">{rule.description}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tabla de Niveles y Requerimientos (100% Editable) */}
          <div className="pt-2 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400 font-semibold uppercase tracking-wider">
                Tabla de Niveles y Requerimientos
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddStakeForm((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[11px] text-slate-300 hover:text-white transition-colors"
                >
                  <Plus className="w-3 h-3 text-emerald-400" />
                  <span>Nuevo nivel</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsEditingTable((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors ${
                    isEditingTable
                      ? "bg-indigo-600 border-indigo-500 text-white"
                      : "bg-slate-950 hover:bg-slate-800 border-slate-800 text-indigo-300"
                  }`}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>{isEditingTable ? "Listo" : "Editar tabla"}</span>
                </button>
              </div>
            </div>

            {showAddStakeForm && (
              <form
                onSubmit={handleAddStake}
                className="bg-slate-950 border border-emerald-500/35 rounded-xl p-3 space-y-2.5"
              >
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">Nombre</label>
                    <input
                      type="text"
                      value={newStakeName}
                      onChange={(e) => setNewStakeName(e.target.value)}
                      placeholder="Ej: NL16"
                      className="w-full bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-xs text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">Caja 100bb ($)</label>
                    <input
                      type="number"
                      step="any"
                      min={0.5}
                      value={newStakeBuyin}
                      onChange={(e) => setNewStakeBuyin(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-xs text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-rose-400 block mb-1">Bajar (cajas)</label>
                    <input
                      type="number"
                      min={1}
                      value={newStakeDown}
                      onChange={(e) => setNewStakeDown(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-xs text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-amber-300 block mb-1">Mínima (cajas)</label>
                    <input
                      type="number"
                      min={1}
                      value={newStakeMin}
                      onChange={(e) => setNewStakeMin(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-xs text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-emerald-400 block mb-1">Shot (cajas)</label>
                    <input
                      type="number"
                      min={1}
                      value={newStakeShot}
                      onChange={(e) => setNewStakeShot(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-md px-2 py-1 text-xs text-white font-mono"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddStakeForm(false)}
                    className="px-2.5 py-1 text-[11px] text-slate-400 hover:text-white"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    className="px-3 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-[11px] font-semibold text-white"
                  >
                    Agregar nivel
                  </button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto rounded-lg border border-slate-800">
              <table className="w-full text-[11px] text-left">
                <thead className="bg-slate-950 text-slate-400 uppercase font-mono border-b border-slate-800">
                  <tr>
                    <th className="py-2 px-2.5">Límite</th>
                    <th className="py-2 px-2.5">Caja (100bb)</th>
                    <th className="py-2 px-2.5">Bajar</th>
                    <th className="py-2 px-2.5">Banca Mínima</th>
                    <th className="py-2 px-2.5">Meta Shot</th>
                    {isEditingTable && <th className="py-2 px-2 text-right">Quitar</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono">
                  {sortedStakes.map((stk) => {
                    const box = stk.bbValue * 100;
                    const isSelected = stk.id === currentStake.id;

                    return (
                      <tr
                        key={stk.id}
                        onClick={() => {
                          if (!isEditingTable) {
                            setCurrentStakeId(stk.id);
                            setCustomGoalUsd(null);
                            setCustomGoalLabel("");
                          }
                        }}
                        className={`${
                          isSelected
                            ? "bg-indigo-950/35 text-white font-bold"
                            : "text-slate-300 hover:bg-slate-950/60"
                        } ${!isEditingTable ? "cursor-pointer" : ""} transition-colors`}
                      >
                        <td className="py-2 px-2.5">
                          {isEditingTable ? (
                            <input
                              type="text"
                              value={stk.name}
                              onChange={(e) => updateStakeField(stk.id, "name", e.target.value)}
                              className="w-16 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] text-white"
                            />
                          ) : (
                            <span className="flex items-center gap-1.5">
                              {isSelected && (
                                <span className="w-1.5 h-1.5 rounded-full bg-indigo-400" />
                              )}
                              {stk.name}
                            </span>
                          )}
                        </td>

                        <td className="py-2 px-2.5">
                          {isEditingTable ? (
                            <input
                              type="number"
                              step="any"
                              min={0.5}
                              value={Number(box.toFixed(2))}
                              onChange={(e) => {
                                const v = Number(e.target.value);
                                if (!Number.isNaN(v) && v > 0) {
                                  updateStakeField(stk.id, "bbValue", Number((v / 100).toFixed(4)));
                                }
                              }}
                              className="w-16 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] text-white"
                            />
                          ) : (
                            formatUsd(box)
                          )}
                        </td>

                        <td className="py-2 px-2.5 text-rose-400">
                          {isEditingTable ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={1}
                                value={stk.moveDownBuyins}
                                onChange={(e) =>
                                  updateStakeField(stk.id, "moveDownBuyins", e.target.value)
                                }
                                className="w-12 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] text-rose-300"
                              />
                              <span className="text-[10px] text-slate-500">
                                ({formatUsd(box * stk.moveDownBuyins)})
                              </span>
                            </div>
                          ) : (
                            <>
                              {formatUsd(box * stk.moveDownBuyins)}{" "}
                              <span className="text-[10px] text-slate-500">
                                ({stk.moveDownBuyins}c)
                              </span>
                            </>
                          )}
                        </td>

                        <td className="py-2 px-2.5 text-amber-300">
                          {isEditingTable ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={1}
                                value={stk.minBuyins}
                                onChange={(e) =>
                                  updateStakeField(stk.id, "minBuyins", e.target.value)
                                }
                                className="w-12 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] text-amber-200"
                              />
                              <span className="text-[10px] text-slate-500">
                                ({formatUsd(box * stk.minBuyins)})
                              </span>
                            </div>
                          ) : (
                            <>
                              {formatUsd(box * stk.minBuyins)}{" "}
                              <span className="text-[10px] text-slate-500">
                                ({stk.minBuyins}c)
                              </span>
                            </>
                          )}
                        </td>

                        <td className="py-2 px-2.5 text-emerald-400">
                          {isEditingTable ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                min={1}
                                value={stk.shotTakeBuyins}
                                onChange={(e) =>
                                  updateStakeField(stk.id, "shotTakeBuyins", e.target.value)
                                }
                                className="w-12 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] text-emerald-300"
                              />
                              <span className="text-[10px] text-slate-500">
                                ({formatUsd(box * stk.shotTakeBuyins)})
                              </span>
                            </div>
                          ) : (
                            <>
                              {formatUsd(box * stk.shotTakeBuyins)}{" "}
                              <span className="text-[10px] text-slate-500">
                                ({stk.shotTakeBuyins}c)
                              </span>
                            </>
                          )}
                        </td>

                        {isEditingTable && (
                          <td className="py-2 px-2 text-right">
                            <button
                              type="button"
                              disabled={stakes.length <= 1}
                              onClick={() => handleDeleteStake(stk.id)}
                              className="p-1 text-slate-500 hover:text-rose-400 disabled:opacity-30 transition-colors"
                              title="Eliminar nivel"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {!isEditingTable && (
              <p className="text-[10px] text-slate-500">
                Hacé click en cualquier fila para seleccionarla como nivel actual, o tocá{" "}
                <strong className="text-slate-300">Editar tabla</strong> para ajustar límites y cajas a tu gusto.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
