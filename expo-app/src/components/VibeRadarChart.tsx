import React, { useId } from "react";
import { View, Text, StyleSheet } from "react-native";
import Svg, {
  Polygon,
  Line,
  Circle,
  Text as SvgText,
  Defs,
  RadialGradient,
  Stop,
} from "react-native-svg";
import { useI18n } from "../i18n";

export type VibeAxesValues = {
  humor?: number;
  energy?: number;
  lifestyle?: number;
  weekend?: number;
  loveLanguage?: number;
  firstStep?: number;
};

export type VibeRadarProps = VibeAxesValues & {
  size?: number;
  glow?: boolean;
  compareWith?: VibeAxesValues | null;
  primaryLabel?: string;
  compareLabel?: string;
  showLegend?: boolean;
};

export const VibeRadarChart = React.memo(function VibeRadarChart({
  humor = 50,
  energy = 50,
  lifestyle = 50,
  weekend = 50,
  loveLanguage = 50,
  firstStep = 50,
  size = 260,
  glow = true,
  compareWith = null,
  primaryLabel,
  compareLabel,
  showLegend = true,
}: VibeRadarProps) {
  const { t, lang } = useI18n();
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const pinkGradId = `vibePink_${safeId}`;
  const cyanGradId = `vibeCyan_${safeId}`;

  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.315;

  const dimensions = [
    { label: t("radar.humor"), value: humor, compare: compareWith?.humor ?? 50, angle: -90 },
    { label: t("radar.energy"), value: energy, compare: compareWith?.energy ?? 50, angle: -30 },
    {
      label: t("radar.lifestyle"),
      value: lifestyle,
      compare: compareWith?.lifestyle ?? 50,
      angle: 30,
    },
    { label: t("radar.weekend"), value: weekend, compare: compareWith?.weekend ?? 50, angle: 90 },
    {
      label: t("radar.loveLanguage"),
      value: loveLanguage,
      compare: compareWith?.loveLanguage ?? 50,
      angle: 150,
    },
    {
      label: t("radar.firstStep"),
      value: firstStep,
      compare: compareWith?.firstStep ?? 50,
      angle: 210,
    },
  ];

  const toRad = (deg: number) => (deg * Math.PI) / 180;

  // Concentric Hexagonal grid levels (25%, 50%, 75%, 100%)
  const gridLevels = [0.25, 0.5, 0.75, 1.0];

  const gridHexagons = gridLevels.map((lvl) =>
    dimensions
      .map((d) => {
        const x = cx + r * lvl * Math.cos(toRad(d.angle));
        const y = cy + r * lvl * Math.sin(toRad(d.angle));
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ")
  );

  // Target / primary user polygon
  const dataPoints = dimensions.map((d) => {
    const norm = Math.max(20, Math.min(100, d.value)) / 100;
    const x = cx + r * norm * Math.cos(toRad(d.angle));
    const y = cy + r * norm * Math.sin(toRad(d.angle));
    return { x, y, value: d.value };
  });
  const dataPolygon = dataPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  // Optional currentUser comparison polygon (sky-cyan #38bdf8)
  const hasCompare = Boolean(compareWith);
  const comparePoints = hasCompare
    ? dimensions.map((d) => {
        const norm = Math.max(20, Math.min(100, d.compare)) / 100;
        const x = cx + r * norm * Math.cos(toRad(d.angle));
        const y = cy + r * norm * Math.sin(toRad(d.angle));
        return { x, y, value: d.compare };
      })
    : [];
  const comparePolygon = comparePoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  const usePinkStyle = glow || hasCompare;
  const resolvedPrimaryLabel =
    primaryLabel || (lang === "tr" ? "Onun Vibe'ı" : "Their Vibe");
  const resolvedCompareLabel =
    compareLabel || (lang === "tr" ? "Senin Vibe'ın" : "Your Vibe");

  return (
    <View style={styles.wrapper}>
      <View
        style={[
          styles.baseContainer,
          glow && styles.glowShadow,
          {
            width: size,
            height: size,
          },
        ]}
      >
        <Svg width={size} height={size}>
          <Defs>
            {/* Neon Pink Radial Gradient for Primary Polygon */}
            <RadialGradient id={pinkGradId} cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0%" stopColor="#FF007F" stopOpacity="0.42" />
              <Stop offset="70%" stopColor="#FF007F" stopOpacity="0.22" />
              <Stop offset="100%" stopColor="#FF007F" stopOpacity="0.08" />
            </RadialGradient>

            {/* Glowing Sky-Cyan Radial Gradient for YOUR Comparison Polygon */}
            <RadialGradient id={cyanGradId} cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0%" stopColor="#38bdf8" stopOpacity="0.34" />
              <Stop offset="70%" stopColor="#38bdf8" stopOpacity="0.16" />
              <Stop offset="100%" stopColor="#38bdf8" stopOpacity="0.05" />
            </RadialGradient>
          </Defs>

          {/* Concentric Hexagonal Grid */}
          {gridHexagons.map((points, idx) => {
            const isOuter = idx === 3;
            return (
              <Polygon
                key={`hex-grid-${idx}`}
                points={points}
                fill={
                  isOuter
                    ? usePinkStyle
                      ? "rgba(255, 0, 127, 0.025)"
                      : "rgba(139, 92, 246, 0.02)"
                    : "none"
                }
                stroke={
                  isOuter
                    ? usePinkStyle
                      ? "rgba(255, 0, 127, 0.38)"
                      : "#3f3f46"
                    : "#27272a"
                }
                strokeWidth={isOuter ? "1.3" : "0.8"}
                strokeDasharray={isOuter ? "none" : "3,3"}
              />
            );
          })}

          {/* 6 Radial Axis Lines */}
          {dimensions.map((d, idx) => {
            const x2 = cx + r * Math.cos(toRad(d.angle));
            const y2 = cy + r * Math.sin(toRad(d.angle));
            return (
              <Line
                key={`axis-${idx}`}
                x1={cx}
                y1={cy}
                x2={x2}
                y2={y2}
                stroke="#3f3f46"
                strokeWidth="0.8"
                strokeOpacity="0.6"
              />
            );
          })}

          {/* COMPARISON LAYER: YOUR POLYGON (Sky-Cyan #38bdf8) */}
          {hasCompare ? (
            <>
              <Polygon
                points={comparePolygon}
                fill="none"
                stroke="#38bdf8"
                strokeWidth="7"
                strokeOpacity="0.16"
                strokeLinejoin="round"
              />
              <Polygon
                points={comparePolygon}
                fill={`url(#${cyanGradId})`}
                stroke="none"
              />
              <Polygon
                points={comparePolygon}
                fill="none"
                stroke="#38bdf8"
                strokeWidth="1.9"
                strokeLinejoin="round"
              />
              {comparePoints.map((p, idx) => (
                <React.Fragment key={`cmp-dot-${idx}`}>
                  <Circle cx={p.x} cy={p.y} r="5.5" fill="#38bdf8" fillOpacity="0.26" />
                  <Circle cx={p.x} cy={p.y} r="3" fill="#38bdf8" />
                  <Circle cx={p.x} cy={p.y} r="1.2" fill="#ffffff" />
                </React.Fragment>
              ))}
            </>
          ) : null}

          {/* PRIMARY LAYER: NEON GLOW HALOS */}
          {usePinkStyle ? (
            <>
              <Polygon
                points={dataPolygon}
                fill="none"
                stroke="#FF007F"
                strokeWidth={glow ? "13" : "8"}
                strokeOpacity={glow ? "0.12" : "0.10"}
                strokeLinejoin="round"
              />
              <Polygon
                points={dataPolygon}
                fill="none"
                stroke="#FF007F"
                strokeWidth={glow ? "6.5" : "4.5"}
                strokeOpacity={glow ? "0.28" : "0.22"}
                strokeLinejoin="round"
              />
            </>
          ) : null}

          {/* Primary Polygon Fill */}
          <Polygon
            points={dataPolygon}
            fill={usePinkStyle ? `url(#${pinkGradId})` : "rgba(139, 92, 246, 0.18)"}
            stroke="none"
          />

          {/* Primary Sharp Stroke */}
          <Polygon
            points={dataPolygon}
            fill="none"
            stroke={usePinkStyle ? "#FF007F" : "#a78bfa"}
            strokeWidth="2"
            strokeLinejoin="round"
          />

          {/* Fine Inner Highlight */}
          {usePinkStyle ? (
            <Polygon
              points={dataPolygon}
              fill="none"
              stroke="#ffffff"
              strokeWidth="0.7"
              strokeOpacity="0.7"
              strokeLinejoin="round"
            />
          ) : null}

          {/* Primary Vertices */}
          {dataPoints.map((p, idx) => (
            <React.Fragment key={`dot-${idx}`}>
              {usePinkStyle ? (
                <>
                  <Circle cx={p.x} cy={p.y} r="6.5" fill="#FF007F" fillOpacity="0.28" />
                  <Circle cx={p.x} cy={p.y} r="3.6" fill="#FF007F" />
                  <Circle cx={p.x} cy={p.y} r="1.6" fill="#ffffff" />
                </>
              ) : (
                <Circle cx={p.x} cy={p.y} r="3" fill="#a78bfa" />
              )}
            </React.Fragment>
          ))}

          {/* Axis Labels */}
          {dimensions.map((d, idx) => {
            const labelDist = r + 24;
            const lx = cx + labelDist * Math.cos(toRad(d.angle));
            const ly = cy + labelDist * Math.sin(toRad(d.angle)) + 4;
            return (
              <SvgText
                key={`label-${idx}`}
                x={lx}
                y={ly}
                fill="#f4f4f5"
                fontSize="11"
                fontWeight="800"
                textAnchor="middle"
                letterSpacing="0.3"
              >
                {d.label}
              </SvgText>
            );
          })}
        </Svg>
      </View>

      {/* Compact Legend for Dual-Overlay Comparison */}
      {hasCompare && showLegend ? (
        <View style={styles.legendRow}>
          <View style={styles.legendPillPink}>
            <View style={[styles.legendDot, { backgroundColor: "#FF007F" }]} />
            <Text style={styles.legendTextPink} numberOfLines={1}>
              {resolvedPrimaryLabel}
            </Text>
          </View>
          <View style={styles.legendPillCyan}>
            <View style={[styles.legendDot, { backgroundColor: "#38bdf8" }]} />
            <Text style={styles.legendTextCyan} numberOfLines={1}>
              {resolvedCompareLabel}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    alignItems: "center",
    justifyContent: "center",
  },
  baseContainer: {
    alignItems: "center",
    justifyContent: "center",
  },
  glowShadow: {
    shadowColor: "#FF007F",
    shadowOffset: { width: 0, height: 0 },
    shadowRadius: 14,
    shadowOpacity: 0.75,
    elevation: 10,
  },
  legendRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    marginTop: 4,
    flexWrap: "wrap",
  },
  legendPillPink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255, 0, 127, 0.45)",
    backgroundColor: "rgba(255, 0, 127, 0.12)",
  },
  legendPillCyan: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(56, 189, 248, 0.45)",
    backgroundColor: "rgba(56, 189, 248, 0.12)",
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
  },
  legendTextPink: {
    fontSize: 11,
    fontWeight: "800",
    color: "#fbcfe8",
    maxWidth: 120,
  },
  legendTextCyan: {
    fontSize: 11,
    fontWeight: "800",
    color: "#bae6fd",
    maxWidth: 120,
  },
});
