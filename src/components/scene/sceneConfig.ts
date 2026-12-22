export type StationId =
  | "session"
  | "cooldown"
  | "hand-lab"
  | "leaks"
  | "preflop"
  | "study";

export type StationShore = "left" | "center" | "right";

export interface StationSubView {
  id: string;
  label: string;
}

export interface StationConfig {
  id: StationId;
  code: string;
  title: string;
  subtitle: string;
  shore: StationShore;
  shoreLabel: string;
  featured?: boolean;
  /** Normalized position in the 1000x600 spatial coordinate system (percentage of canvas) */
  xPct: number;
  yPct: number;
  /** Entrance delay after skyline pathLength draw */
  entranceDelay: number;
  subViews?: StationSubView[];
}

export interface FlowConnection {
  id: string;
  from: StationId;
  to: StationId;
  /** Cubic bezier SVG path in 1000x600 viewBox space */
  path: string;
  /** Slight emphasis on primary central axis */
  primary?: boolean;
  /** Animation duration in seconds for traveling light pulse */
  pulseDuration: number;
  pulseDelay: number;
}

export const IST_COORDINATES = "41.0082° N, 28.9784° E";

export const IST_SPRING = {
  type: "spring" as const,
  stiffness: 260,
  damping: 28,
  mass: 0.9,
};

export const STATIONS: StationConfig[] = [
  {
    id: "session",
    code: "IST · 01",
    title: "Sesión & Reloj",
    subtitle: "Warm-up, mesas activas y ritmo por hora",
    shore: "left",
    shoreLabel: "Orilla Izquierda · Operativa",
    xPct: 18.5,
    yPct: 29,
    entranceDelay: 0.62,
    subViews: [
      { id: "session", label: "Sesión & Reloj" },
      { id: "bankroll", label: "Gestión de Banca" },
    ],
  },
  {
    id: "cooldown",
    code: "IST · 02",
    title: "Cool-down",
    subtitle: "Cierre de sesión, calidad A/B/C y registro",
    shore: "left",
    shoreLabel: "Orilla Izquierda · Operativa",
    xPct: 18.5,
    yPct: 57,
    entranceDelay: 0.72,
  },
  {
    id: "hand-lab",
    code: "IST · 03",
    title: "Laboratorio de Manos",
    subtitle: "Eje central de revisión, líneas y lectura de spots",
    shore: "center",
    shoreLabel: "Eje Principal · Bósforo",
    featured: true,
    xPct: 50,
    yPct: 26.5,
    entranceDelay: 0.54,
  },
  {
    id: "leaks",
    code: "IST · 04",
    title: "Leaks & Spots",
    subtitle: "Diagnóstico PT4, desviaciones EV y tendencias",
    shore: "center",
    shoreLabel: "Eje Principal · Análisis",
    xPct: 50,
    yPct: 56.5,
    entranceDelay: 0.66,
  },
  {
    id: "preflop",
    code: "IST · 05",
    title: "Tablas Preflop",
    subtitle: "Matriz 13×13, frecuencias GTO y postflop",
    shore: "right",
    shoreLabel: "Orilla Derecha · Estudio",
    xPct: 81.5,
    yPct: 29,
    entranceDelay: 0.78,
    subViews: [
      { id: "preflop", label: "Matriz Preflop 13×13" },
      { id: "postflop", label: "Estrategia Postflop" },
    ],
  },
  {
    id: "study",
    code: "IST · 06",
    title: "Sala de Estudio",
    subtitle: "Entrenador GTO, drills y guía de exploits",
    shore: "right",
    shoreLabel: "Orilla Derecha · Estudio",
    xPct: 81.5,
    yPct: 57,
    entranceDelay: 0.86,
    subViews: [
      { id: "drills", label: "Sala de Estudio" },
      { id: "exploits", label: "Guía de Exploits" },
    ],
  },
];

export const STATION_MAP: Record<StationId, StationConfig> = STATIONS.reduce(
  (acc, st) => {
    acc[st.id] = st;
    return acc;
  },
  {} as Record<StationId, StationConfig>
);

/**
 * Curved architectural flow paths connecting the 6 stations in 1000x600 coordinate space.
 * Anchor centers correspond directly to xPct * 10 and yPct * 6.
 */
export const FLOW_CONNECTIONS: FlowConnection[] = [
  {
    id: "session-cooldown",
    from: "session",
    to: "cooldown",
    path: "M 185 174 C 154 242, 154 274, 185 342",
    pulseDuration: 9.5,
    pulseDelay: 0,
  },
  {
    id: "session-handlab",
    from: "session",
    to: "hand-lab",
    path: "M 185 174 C 300 132, 378 134, 500 159",
    pulseDuration: 11,
    pulseDelay: 1.4,
  },
  {
    id: "cooldown-leaks",
    from: "cooldown",
    to: "leaks",
    path: "M 185 342 C 296 378, 384 374, 500 339",
    pulseDuration: 12.5,
    pulseDelay: 2.2,
  },
  {
    id: "handlab-leaks",
    from: "hand-lab",
    to: "leaks",
    path: "M 500 159 C 500 220, 500 280, 500 339",
    primary: true,
    pulseDuration: 7.5,
    pulseDelay: 0.6,
  },
  {
    id: "handlab-preflop",
    from: "hand-lab",
    to: "preflop",
    path: "M 500 159 C 622 134, 700 132, 815 174",
    pulseDuration: 11.5,
    pulseDelay: 3.1,
  },
  {
    id: "leaks-study",
    from: "leaks",
    to: "study",
    path: "M 500 339 C 616 374, 704 378, 815 342",
    pulseDuration: 12,
    pulseDelay: 1.8,
  },
  {
    id: "preflop-study",
    from: "preflop",
    to: "study",
    path: "M 815 174 C 846 242, 846 274, 815 342",
    pulseDuration: 10,
    pulseDelay: 4.0,
  },
];
