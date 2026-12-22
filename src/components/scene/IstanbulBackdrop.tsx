"use client";

import React from "react";
import { motion, MotionValue, useTransform } from "framer-motion";
import { IST_COORDINATES } from "./sceneConfig";

interface IstanbulBackdropProps {
  /** Normalized cursor spring X (-1 to 1) */
  mouseX: MotionValue<number>;
  /** Normalized cursor spring Y (-1 to 1) */
  mouseY: MotionValue<number>;
  /** Whether a station overlay is currently active */
  isDimmed: boolean;
  /** Whether live poker session is running */
  isSessionLive: boolean;
}

const SKY_STARS = [
  { cx: 118, cy: 78, r: 1.1, delay: "0s" },
  { cx: 264, cy: 112, r: 0.9, delay: "2.1s" },
  { cx: 412, cy: 64, r: 1.2, delay: "4.3s" },
  { cx: 618, cy: 84, r: 0.95, delay: "1.5s" },
  { cx: 792, cy: 58, r: 1.15, delay: "3.4s" },
  { cx: 944, cy: 108, r: 0.85, delay: "5.2s" },
  { cx: 1128, cy: 74, r: 1.1, delay: "0.9s" },
  { cx: 1316, cy: 118, r: 0.9, delay: "2.8s" },
  { cx: 1472, cy: 82, r: 1.0, delay: "4.8s" },
];

function sampleQuadBezier(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  count: number
) {
  return Array.from({ length: count }, (_, idx) => {
    const t = (idx + 1) / (count + 1);
    const mt = 1 - t;
    const x = mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0];
    const y = mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1];
    return { x: Number(x.toFixed(1)), topY: Number(y.toFixed(1)) };
  }).filter((pt) => pt.topY < 657);
}

// Exact suspender cable anchors sampled directly on the quadratic Bezier main cables
const MAIN_SPAN_SUSPENDERS = sampleQuadBezier([544, 440], [800, 832], [1056, 440], 19);
const LEFT_SPAN_SUSPENDERS = sampleQuadBezier([236, 668], [418, 618], [544, 440], 9);
const RIGHT_SPAN_SUSPENDERS = sampleQuadBezier([1056, 440], [1182, 618], [1364, 668], 9);

export default function IstanbulBackdrop({
  mouseX,
  mouseY,
  isDimmed,
  isSessionLive,
}: IstanbulBackdropProps) {
  // Multi-depth 2.5D parallax transforms (pure GPU translate3d via motion values)
  const skyX = useTransform(mouseX, [-1, 1], [-5, 5]);
  const skyY = useTransform(mouseY, [-1, 1], [-3, 3]);

  const skylineX = useTransform(mouseX, [-1, 1], [-12, 12]);
  const skylineY = useTransform(mouseY, [-1, 1], [-5, 5]);

  const bridgeX = useTransform(mouseX, [-1, 1], [-19, 19]);
  const bridgeY = useTransform(mouseY, [-1, 1], [-7, 7]);

  const waterX = useTransform(mouseX, [-1, 1], [-24, 24]);
  const waterY = useTransform(mouseY, [-1, 1], [-4, 4]);

  return (
    <motion.div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden select-none"
      animate={{
        opacity: isDimmed ? 0.24 : 1,
        scale: isDimmed ? 0.985 : 1,
      }}
      transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
    >
      {/* Base twilight canvas gradient (strictly deep night slate + faint warm amber dusk, zero neon) */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 80% 42% at 50% 73%, rgba(212, 148, 58, 0.095) 0%, rgba(212, 148, 58, 0.03) 38%, rgba(13, 17, 23, 0) 72%), linear-gradient(180deg, #0b0f15 0%, #0d1117 56%, #111822 76%, #0b1017 100%)",
        }}
      />

      {/* LAYER 0: Architectural Drafting Grid, Celestial Arc & Faint IST Watermark */}
      <motion.div
        style={{ x: skyX, y: skyY }}
        className="absolute -inset-6 will-change-transform"
      >
        <svg
          viewBox="0 0 1600 900"
          preserveAspectRatio="xMidYMid slice"
          className="h-full w-full"
        >
          {/* Subtle architectural survey grid lines */}
          <g stroke="#ece7dd" strokeOpacity="0.038" strokeWidth="1">
            <line x1="296" y1="0" x2="296" y2="900" />
            <line x1="544" y1="0" x2="544" y2="900" strokeDasharray="3 7" />
            <line x1="800" y1="0" x2="800" y2="900" />
            <line x1="1056" y1="0" x2="1056" y2="900" strokeDasharray="3 7" />
            <line x1="1304" y1="0" x2="1304" y2="900" />
            <line x1="0" y1="252" x2="1600" y2="252" />
            <line x1="0" y1="510" x2="1600" y2="510" />
            <line x1="0" y1="712" x2="1600" y2="712" stroke="#d4943a" strokeOpacity="0.14" />
          </g>

          {/* Subtle meridian compass arc over the Bosphorus */}
          <motion.path
            d="M 380 712 A 420 420 0 0 1 1220 712"
            fill="none"
            stroke="#ece7dd"
            strokeOpacity="0.06"
            strokeWidth="1"
            strokeDasharray="4 8"
            initial={{ pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
          />

          {/* Subtle architectural crescent in the upper-right sky */}
          <g transform="translate(1390 124)" opacity="0.45">
            <circle cx="0" cy="0" r="14" fill="none" stroke="#d4943a" strokeOpacity="0.35" strokeWidth="1" />
            <path
              d="M 4 -10 A 11 11 0 1 0 4 10 A 8.5 8.5 0 1 1 4 -10 Z"
              fill="#ece7dd"
              fillOpacity="0.45"
            />
          </g>

          {/* Sparse dusk stars */}
          {SKY_STARS.map((star, i) => (
            <circle
              key={i}
              cx={star.cx}
              cy={star.cy}
              r={star.r}
              fill="#ece7dd"
              className="ist-star"
              style={{ animationDelay: star.delay }}
            />
          ))}

          {/* Discreet oversized architectural watermark */}
          <text
            x="800"
            y="438"
            textAnchor="middle"
            fill="#ece7dd"
            fillOpacity="0.022"
            fontSize="240"
            fontWeight="700"
            letterSpacing="44"
            fontFamily="var(--font-sans), sans-serif"
          >
            IST
          </text>
        </svg>
      </motion.div>

      {/* LAYER 1: Stylized Istanbul Skyline (Domes, Minarets, Galata Tower & Anatolian Shore) */}
      <motion.div
        style={{ x: skylineX, y: skylineY }}
        className="absolute -inset-6 will-change-transform"
      >
        <svg
          viewBox="0 0 1600 900"
          preserveAspectRatio="xMidYMax slice"
          className="h-full w-full"
        >
          {/* Distant hazy Anatolian/European ridges */}
          <path
            d="M 0 712 L 0 650 Q 110 622, 230 644 Q 360 668, 495 692 L 580 712 Z"
            fill="#121822"
            fillOpacity="0.72"
          />
          <path
            d="M 1020 712 L 1110 688 Q 1245 648, 1385 636 Q 1495 628, 1600 644 L 1600 712 Z"
            fill="#121822"
            fillOpacity="0.72"
          />

          {/* Left Shore Silhouette (European Side: Mosque Domes, Slender Minarets & Galata Tower) */}
          <g>
            {/* Translucent architectural massing */}
            <path
              d="
                M 0 712 L 0 664 L 38 664 L 38 650 L 72 650 L 72 662 L 96 662
                L 96 640 C 96 604, 152 604, 152 640 L 152 646
                C 162 630, 186 630, 194 646 L 194 662
                L 240 662 L 240 648 L 262 648 L 262 590 L 270 572 L 278 590 L 278 654
                L 322 654 C 330 636, 358 636, 366 654 L 366 668
                L 418 668 L 418 680 L 478 680 L 498 712 Z
              "
              fill="#151c26"
              fillOpacity="0.88"
            />

            {/* Minarets on European Shore */}
            <g stroke="#ece7dd" strokeOpacity="0.22" strokeWidth="1.2" fill="#151c26">
              {/* Tall Minaret Left of Main Dome */}
              <path d="M 86 662 L 86 564 L 89 544 L 92 564 L 92 662 Z" />
              <line x1="84" y1="582" x2="94" y2="582" stroke="#d4943a" strokeOpacity="0.42" />
              {/* Tall Minaret Right of Main Dome */}
              <path d="M 199 662 L 199 558 L 202 538 L 205 558 L 205 662 Z" />
              <line x1="197" y1="578" x2="207" y2="578" stroke="#d4943a" strokeOpacity="0.42" />
              {/* Slender Distant Minaret */}
              <path d="M 374 668 L 374 596 L 376.5 581 L 379 596 L 379 668 Z" />
            </g>

            {/* Animated architectural elevation contour — European Side */}
            <motion.path
              d="
                M 0 664 L 38 664 L 38 650 L 72 650 L 72 662 L 86 662 L 86 564 L 89 544 L 92 564 L 92 640
                C 96 604, 152 604, 152 640 L 152 646 C 162 630, 186 630, 194 646 L 194 662
                L 199 662 L 199 558 L 202 538 L 205 558 L 205 662
                L 240 662 L 240 648 L 262 648 L 262 590 L 270 572 L 278 590 L 278 654
                L 322 654 C 330 636, 358 636, 366 654 L 366 668 L 418 668 L 418 680 L 478 680 L 498 712
              "
              fill="none"
              stroke="#ece7dd"
              strokeOpacity="0.26"
              strokeWidth="1.15"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={{ pathLength: 0, opacity: 0.2 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 1.35, ease: [0.22, 1, 0.36, 1] }}
            />

            {/* Warm amber dome crown accents */}
            <motion.path
              d="M 102 622 C 114 606, 134 606, 146 622"
              fill="none"
              stroke="#d4943a"
              strokeOpacity="0.55"
              strokeWidth="1.25"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.9, delay: 0.55, ease: "easeOut" }}
            />
            <line x1="124" y1="600" x2="124" y2="611" stroke="#d4943a" strokeOpacity="0.65" strokeWidth="1.2" />
            {/* Galata tower tiny warm spire beacon */}
            <circle cx="270" cy="570" r="1.6" fill="#d4943a" fillOpacity="0.7" />
          </g>

          {/* Right Shore Silhouette (Anatolian Side: Maiden's Tower, Üsküdar Mosque Domes & Coastal Steps) */}
          <g>
            {/* Maiden's Tower (Kiz Kulesi) offshore islet silhouette */}
            <path
              d="M 1112 712 L 1122 698 L 1144 698 L 1148 674 L 1152 664 L 1156 674 L 1160 698 L 1182 698 L 1192 712 Z"
              fill="#151c26"
              fillOpacity="0.88"
            />
            <motion.path
              d="M 1112 712 L 1122 698 L 1144 698 L 1148 674 L 1152 664 L 1156 674 L 1160 698 L 1182 698 L 1192 712"
              fill="none"
              stroke="#d4943a"
              strokeOpacity="0.42"
              strokeWidth="1.1"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 1.0, delay: 0.4, ease: "easeOut" }}
            />
            <circle cx="1152" cy="662" r="1.6" fill="#d4943a" fillOpacity="0.75" />

            {/* Anatolian mainland massing */}
            <path
              d="
                M 1212 712 L 1236 682 L 1286 682 L 1286 666 L 1334 666
                C 1344 638, 1384 638, 1394 666 L 1394 656
                C 1406 620, 1464 620, 1476 656 L 1476 664
                L 1528 664 L 1528 652 L 1600 652 L 1600 712 Z
              "
              fill="#151c26"
              fillOpacity="0.88"
            />

            {/* Anatolian Minarets */}
            <g stroke="#ece7dd" strokeOpacity="0.22" strokeWidth="1.2" fill="#151c26">
              <path d="M 1397 664 L 1397 572 L 1399.5 554 L 1402 572 L 1402 664 Z" />
              <line x1="1395" y1="590" x2="1404" y2="590" stroke="#d4943a" strokeOpacity="0.42" />
              <path d="M 1481 664 L 1481 564 L 1484 545 L 1487 564 L 1487 664 Z" />
              <line x1="1479" y1="582" x2="1489" y2="582" stroke="#d4943a" strokeOpacity="0.42" />
            </g>

            {/* Animated architectural elevation contour — Anatolian Side */}
            <motion.path
              d="
                M 1212 712 L 1236 682 L 1286 682 L 1286 666 L 1334 666
                C 1344 638, 1384 638, 1394 666 L 1394 656
                C 1406 620, 1464 620, 1476 656 L 1476 664
                L 1528 664 L 1528 652 L 1600 652
              "
              fill="none"
              stroke="#ece7dd"
              strokeOpacity="0.25"
              strokeWidth="1.15"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={{ pathLength: 0, opacity: 0.2 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 1.35, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            />

            <motion.path
              d="M 1412 634 C 1426 620, 1446 620, 1460 634"
              fill="none"
              stroke="#d4943a"
              strokeOpacity="0.52"
              strokeWidth="1.2"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.9, delay: 0.65, ease: "easeOut" }}
            />
            <line x1="1436" y1="613" x2="1436" y2="624" stroke="#d4943a" strokeOpacity="0.6" strokeWidth="1.2" />
          </g>
        </svg>
      </motion.div>

      {/* LAYER 2: The Bosphorus Suspension Bridge (Architectural Linework + Ambient Crossing Lights) */}
      <motion.div
        style={{ x: bridgeX, y: bridgeY }}
        className="absolute -inset-6 will-change-transform"
      >
        <svg
          viewBox="0 0 1600 900"
          preserveAspectRatio="xMidYMax slice"
          className="h-full w-full"
        >
          <defs>
            <clipPath id="bridgeDeckClip">
              <rect x="236" y="646" width="1128" height="28" />
            </clipPath>
          </defs>

          {/* Vertical suspender cables (fade in softly after main cables draw) */}
          <motion.g
            stroke="#ece7dd"
            strokeOpacity="0.13"
            strokeWidth="0.9"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8, delay: 0.72 }}
          >
            {LEFT_SPAN_SUSPENDERS.map((s, i) => (
              <line key={`l-${i}`} x1={s.x} y1={s.topY} x2={s.x} y2="660" />
            ))}
            {MAIN_SPAN_SUSPENDERS.map((s, i) => (
              <line key={`m-${i}`} x1={s.x} y1={s.topY} x2={s.x} y2="660" />
            ))}
            {RIGHT_SPAN_SUSPENDERS.map((s, i) => (
              <line key={`r-${i}`} x1={s.x} y1={s.topY} x2={s.x} y2="660" />
            ))}
          </motion.g>

          {/* Main Catenary Suspension Cables (Copper-Amber primary linework) */}
          <motion.path
            d="M 236 668 Q 418 618, 544 440"
            fill="none"
            stroke="#d4943a"
            strokeOpacity="0.62"
            strokeWidth="1.65"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.95, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
          />
          <motion.path
            d="M 544 440 Q 800 832, 1056 440"
            fill="none"
            stroke="#d4943a"
            strokeOpacity="0.72"
            strokeWidth="1.9"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.15, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
          />
          <motion.path
            d="M 1056 440 Q 1182 618, 1364 668"
            fill="none"
            stroke="#d4943a"
            strokeOpacity="0.62"
            strokeWidth="1.65"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.95, delay: 0.3, ease: [0.22, 1, 0.36, 1] }}
          />

          {/* Secondary subtle parallel cable echo for architectural depth */}
          <motion.path
            d="M 544 447 Q 800 839, 1056 447"
            fill="none"
            stroke="#ece7dd"
            strokeOpacity="0.16"
            strokeWidth="0.9"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.2, delay: 0.32, ease: "easeOut" }}
          />

          {/* Left Suspension Tower (x = 544, aligned cleanly in corridor between Left & Center columns) */}
          <motion.g
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.85, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
          >
            {/* Pier base */}
            <rect x="530" y="698" width="28" height="14" fill="#18212d" stroke="#ece7dd" strokeOpacity="0.25" strokeWidth="1" />
            {/* Twin legs */}
            <path d="M 535 700 L 538 438 L 542 438 L 541 700 Z" fill="#17202c" stroke="#ece7dd" strokeOpacity="0.34" strokeWidth="1.1" />
            <path d="M 547 700 L 546 438 L 550 438 L 553 700 Z" fill="#17202c" stroke="#ece7dd" strokeOpacity="0.34" strokeWidth="1.1" />
            {/* Portal crossbeams */}
            <line x1="538" y1="452" x2="550" y2="452" stroke="#d4943a" strokeOpacity="0.65" strokeWidth="2.2" />
            <line x1="537" y1="514" x2="551" y2="514" stroke="#ece7dd" strokeOpacity="0.35" strokeWidth="1.6" />
            <line x1="536" y1="582" x2="552" y2="582" stroke="#ece7dd" strokeOpacity="0.35" strokeWidth="1.6" />
            {/* Subtle X-bracing */}
            <line x1="538" y1="454" x2="550" y2="512" stroke="#ece7dd" strokeOpacity="0.14" strokeWidth="0.8" />
            <line x1="550" y1="454" x2="538" y2="512" stroke="#ece7dd" strokeOpacity="0.14" strokeWidth="0.8" />
            {/* Tower top aviation beacon */}
            <circle cx="544" cy="434" r="2.1" fill={isSessionLive ? "#2e8b8b" : "#d4943a"} fillOpacity="0.9" />
          </motion.g>

          {/* Right Suspension Tower (x = 1056, aligned cleanly in corridor between Center & Right columns) */}
          <motion.g
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.85, delay: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            <rect x="1042" y="698" width="28" height="14" fill="#18212d" stroke="#ece7dd" strokeOpacity="0.25" strokeWidth="1" />
            <path d="M 1047 700 L 1050 438 L 1054 438 L 1053 700 Z" fill="#17202c" stroke="#ece7dd" strokeOpacity="0.34" strokeWidth="1.1" />
            <path d="M 1059 700 L 1058 438 L 1062 438 L 1065 700 Z" fill="#17202c" stroke="#ece7dd" strokeOpacity="0.34" strokeWidth="1.1" />
            <line x1="1050" y1="452" x2="1062" y2="452" stroke="#d4943a" strokeOpacity="0.65" strokeWidth="2.2" />
            <line x1="1049" y1="514" x2="1063" y2="514" stroke="#ece7dd" strokeOpacity="0.35" strokeWidth="1.6" />
            <line x1="1048" y1="582" x2="1064" y2="582" stroke="#ece7dd" strokeOpacity="0.35" strokeWidth="1.6" />
            <line x1="1050" y1="454" x2="1062" y2="512" stroke="#ece7dd" strokeOpacity="0.14" strokeWidth="0.8" />
            <line x1="1062" y1="454" x2="1050" y2="512" stroke="#ece7dd" strokeOpacity="0.14" strokeWidth="0.8" />
            <circle cx="1056" cy="434" r="2.1" fill={isSessionLive ? "#2e8b8b" : "#d4943a"} fillOpacity="0.9" />
          </motion.g>

          {/* Horizontal Bridge Road Deck Truss */}
          <motion.path
            d="M 180 660 L 1420 660"
            fill="none"
            stroke="#ece7dd"
            strokeOpacity="0.45"
            strokeWidth="2.2"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.1, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
          />
          <motion.path
            d="M 210 666 L 1390 666"
            fill="none"
            stroke="#d4943a"
            strokeOpacity="0.32"
            strokeWidth="1.1"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.1, delay: 0.2, ease: "easeOut" }}
          />

          {/* Ambient Slow-Moving Light Dots Crossing the Bosphorus Bridge */}
          <g clipPath="url(#bridgeDeckClip)">
            <g className="ist-traffic-east" style={{ animationDelay: "0s" }}>
              <ellipse cx="265" cy="658" rx="4.5" ry="1.4" fill="#d4943a" fillOpacity="0.88" />
              <circle cx="269" cy="658" r="1.4" fill="#ece7dd" />
            </g>
            <g className="ist-traffic-east" style={{ animationDelay: "-11s" }}>
              <ellipse cx="265" cy="658" rx="3.5" ry="1.2" fill="#ece7dd" fillOpacity="0.65" />
            </g>
            <g className="ist-traffic-east" style={{ animationDelay: "-19s" }}>
              <ellipse cx="265" cy="658" rx="4" ry="1.3" fill="#d4943a" fillOpacity="0.72" />
            </g>

            <g className="ist-traffic-west" style={{ animationDelay: "-4s" }}>
              <ellipse cx="1335" cy="662" rx="4.2" ry="1.3" fill="#ece7dd" fillOpacity="0.7" />
              <circle cx="1331" cy="662" r="1.2" fill="#d4943a" />
            </g>
            <g className="ist-traffic-west" style={{ animationDelay: "-17s" }}>
              <ellipse cx="1335" cy="662" rx="3.8" ry="1.2" fill="#d4943a" fillOpacity="0.65" />
            </g>
          </g>
        </svg>
      </motion.div>

      {/* LAYER 3: Bosphorus Strait Water Surface & Shimmering Amber Reflections */}
      <motion.div
        style={{ x: waterX, y: waterY }}
        className="absolute -inset-6 will-change-transform"
      >
        <svg
          viewBox="0 0 1600 900"
          preserveAspectRatio="xMidYMax slice"
          className="h-full w-full"
        >
          {/* Deep water base below horizon line (y = 712) */}
          <rect x="0" y="712" width="1600" height="196" fill="#0b1017" fillOpacity="0.82" />

          {/* Crisp shoreline / horizon hair-line */}
          <motion.line
            x1="0"
            y1="712"
            x2="1600"
            y2="712"
            stroke="#d4943a"
            strokeOpacity="0.34"
            strokeWidth="1"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.0, ease: [0.22, 1, 0.36, 1] }}
          />

          {/* Subtle inverted tower reflections in water */}
          <g opacity="0.16">
            <rect x="537" y="714" width="14" height="145" fill="#d4943a" fillOpacity="0.22" />
            <rect x="1049" y="714" width="14" height="145" fill="#d4943a" fillOpacity="0.22" />
            {/* Inverted dome shadows */}
            <path d="M 96 714 C 96 752, 152 752, 152 714 Z" fill="#ece7dd" fillOpacity="0.12" />
            <path d="M 1396 714 C 1406 748, 1464 748, 1476 714 Z" fill="#ece7dd" fillOpacity="0.12" />
          </g>

          {/* Animated horizontal amber & ivory water shimmer ripples (Layer A) */}
          <g className="ist-water-a" strokeLinecap="round">
            <line x1="482" y1="732" x2="606" y2="732" stroke="#d4943a" strokeWidth="1.5" />
            <line x1="510" y1="752" x2="578" y2="752" stroke="#d4943a" strokeWidth="1.2" />
            <line x1="524" y1="774" x2="564" y2="774" stroke="#ece7dd" strokeWidth="1" />
            <line x1="994" y1="732" x2="1118" y2="732" stroke="#d4943a" strokeWidth="1.5" />
            <line x1="1022" y1="752" x2="1090" y2="752" stroke="#d4943a" strokeWidth="1.2" />
            <line x1="1036" y1="774" x2="1076" y2="774" stroke="#ece7dd" strokeWidth="1" />
            <line x1="720" y1="744" x2="880" y2="744" stroke="#d4943a" strokeWidth="1.1" />
            <line x1="112" y1="740" x2="176" y2="740" stroke="#ece7dd" strokeWidth="1" />
            <line x1="1408" y1="742" x2="1478" y2="742" stroke="#ece7dd" strokeWidth="1" />
          </g>

          {/* Animated horizontal water ripples (Layer B - counter-drift) */}
          <g className="ist-water-b" strokeLinecap="round">
            <line x1="250" y1="762" x2="368" y2="762" stroke="#ece7dd" strokeWidth="0.9" />
            <line x1="650" y1="768" x2="770" y2="768" stroke="#d4943a" strokeWidth="1.1" />
            <line x1="836" y1="788" x2="948" y2="788" stroke="#ece7dd" strokeWidth="0.9" />
            <line x1="504" y1="798" x2="588" y2="798" stroke="#d4943a" strokeWidth="1" />
            <line x1="1012" y1="798" x2="1096" y2="798" stroke="#d4943a" strokeWidth="1" />
            <line x1="1220" y1="764" x2="1324" y2="764" stroke="#ece7dd" strokeWidth="0.9" />
            <line x1="392" y1="824" x2="490" y2="824" stroke="#ece7dd" strokeWidth="0.8" />
            <line x1="1110" y1="828" x2="1206" y2="828" stroke="#ece7dd" strokeWidth="0.8" />
          </g>
        </svg>
      </motion.div>

      {/* Subtle SVG Architectural Paper Grain Overlay (removes plastic digital look) */}
      <svg
        className="absolute inset-0 h-full w-full opacity-[0.042] mix-blend-overlay"
        xmlns="http://www.w3.org/2000/svg"
      >
        <filter id="istArchitecturalGrain">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.82"
            numOctaves="3"
            stitchTiles="stitch"
          />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#istArchitecturalGrain)" />
      </svg>

      {/* Corner Architectural Coordinates & Framing Marks */}
      <div className="absolute bottom-4 left-5 flex items-center gap-3 text-[11px] font-mono tracking-[0.14em] text-[#ece7dd]/45">
        <span className="inline-block h-px w-6 bg-[#d4943a]/50" />
        <span className="font-semibold text-[#ece7dd]/65">IST</span>
        <span>·</span>
        <span>{IST_COORDINATES}</span>
      </div>

      <div className="absolute bottom-4 right-5 hidden sm:flex items-center gap-3 text-[10px] font-mono tracking-[0.12em] text-[#ece7dd]/35 uppercase">
        <span>Bosphorus Spatial Desk</span>
        <span className="text-[#d4943a]/50">/</span>
        <span>Enzo Palma</span>
      </div>
    </motion.div>
  );
}
