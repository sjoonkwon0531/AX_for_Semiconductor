import { useState, useEffect, useCallback, useRef } from "react";

// ─── Physics constants & simulation ──────────────────────────────────
const PARAMS = {
  temperature: { min: 200, max: 800, default: 450, unit: "°C", label: "챔버 온도" },
  pressure: { min: 0.1, max: 10, default: 2.0, unit: "Torr", label: "챔버 압력", step: 0.1 },
  gasFlow: { min: 50, max: 500, default: 200, unit: "sccm", label: "전구체 유량" },
  power: { min: 100, max: 1000, default: 400, unit: "W", label: "RF 파워" },
};

function gaussianNoise(mean = 0, std = 1) {
  const u1 = Math.random();
  const u2 = Math.random();
  return mean + std * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function computePhysics(T, P, F, W) {
  const Tn = (T - 200) / 600;
  const Pn = (P - 0.1) / 9.9;
  const Fn = (F - 50) / 450;
  const Wn = (W - 100) / 900;

  return {
    growthRate: Math.max(0.5, 2.5 + 8 * Tn * (1 - 0.3 * Tn) + 2 * Fn - 1.5 * Pn + Wn + gaussianNoise(0, 0.15)),
    uniformity: Math.min(99.5, Math.max(80, 95 - 8 * Math.abs(Tn - 0.5) - 5 * Math.abs(Pn - 0.3) - 3 * Math.abs(Fn - 0.4) + 2 * Wn + gaussianNoise(0, 0.3))),
    stress: -200 + 600 * (Tn - 0.4) - 150 * Pn + 100 * Wn + gaussianNoise(0, 15),
    roughness: Math.max(0.1, 0.3 + 0.8 * Tn * Tn + 0.4 * (1 - Pn) + 0.2 * Wn + gaussianNoise(0, 0.03)),
    particleRisk: Math.min(100, Math.max(0, 5 + 30 * Tn * Tn + 15 * (1 - Pn) + 10 * Wn * Wn + gaussianNoise(0, 1.5))),
    chamberHealth: Math.min(100, Math.max(50, 100 - 0.02 * T - 5 * Wn * Wn - 3 * Pn + gaussianNoise(0, 0.8))),
  };
}

// ─── Sub-components ──────────────────────────────────────────────────

function StatusBadge({ value, thresholds, labels }) {
  let bg, label;
  if (value >= thresholds[1]) { bg = "#1d7a4e"; label = labels[2]; }
  else if (value >= thresholds[0]) { bg = "#b06c10"; label = labels[1]; }
  else { bg = "#c0392b"; label = labels[0]; }
  return (
    <span style={{
      display: "inline-block", padding: "2px 8px", borderRadius: 4,
      fontSize: 11, fontWeight: 600, color: "#fff", background: bg, letterSpacing: "0.02em",
    }}>{label}</span>
  );
}

function MetricCard({ label, value, unit, trend, statusBadge }) {
  const tc = trend > 0 ? "var(--accent-green)" : trend < 0 ? "var(--accent-red)" : "var(--text-secondary)";
  const icon = trend > 0 ? "▲" : trend < 0 ? "▼" : "●";
  return (
    <div style={{
      background: "var(--bg-secondary)", borderRadius: "var(--radius-md)",
      padding: "12px 16px", border: "0.5px solid var(--border-color)",
    }}>
      <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 6, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span>{label}</span>
        {statusBadge}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
        <span style={{ fontSize: 24, fontWeight: 600 }}>{value}</span>
        <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>{unit}</span>
        <span style={{ fontSize: 11, color: tc, marginLeft: "auto" }}>{icon} {Math.abs(trend).toFixed(1)}%</span>
      </div>
    </div>
  );
}

function MiniChart({ data, color, height = 56, width = "100%" }) {
  if (data.length < 2) return <div style={{ height }} />;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const svgW = 200;
  const pts = data.map((v, i) => {
    const x = (i / (data.length - 1)) * svgW;
    const y = height - ((v - min) / range) * (height - 10) - 5;
    return `${x},${y}`;
  }).join(" ");

  return (
    <svg viewBox={`0 0 ${svgW} ${height}`} width={width} height={height} preserveAspectRatio="none" style={{ display: "block" }}>
      <polyline points={pts} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function ChamberViz({ T, P, F, W, health }) {
  const hl = (T - 200) / 600;
  const hc = `rgba(${Math.round(220 * hl)}, ${Math.round(80 * (1 - hl))}, ${Math.round(50 * (1 - hl))}, ${0.15 + 0.35 * hl})`;
  const fl = Math.round(2 + (F - 50) / 450 * 6);
  const po = 0.2 + 0.6 * ((W - 100) / 900);

  return (
    <svg width="100%" viewBox="0 0 280 230" style={{ maxWidth: 300 }}>
      <rect x="40" y="20" width="200" height="165" rx="10" fill={hc} stroke="var(--border-hover)" strokeWidth="1" />
      <text x="140" y="14" textAnchor="middle" fontSize="11" fill="var(--text-secondary)" fontWeight="600">CVD 챔버 단면</text>

      {/* Wafer */}
      <rect x="60" y="155" width="160" height="10" rx="2" fill="var(--text-secondary)" opacity="0.35" />
      <text x="140" y="182" textAnchor="middle" fontSize="9" fill="var(--text-secondary)">웨이퍼 (300mm)</text>

      {/* Gas flow lines */}
      {Array.from({ length: fl }).map((_, i) => (
        <line key={i} x1="50" y1={40 + i * (110 / fl)} x2="230" y2={40 + i * (110 / fl)}
          stroke="#378ADD" strokeWidth="0.8" strokeDasharray="4 3" opacity={0.25 + 0.15 * (i % 2)} />
      ))}

      {/* Plasma glow */}
      <rect x="80" y="60" width="120" height="85" rx="6" fill={`rgba(120, 80, 220, ${po})`} />
      {po > 0.5 && <text x="140" y="108" textAnchor="middle" fontSize="9" fill="#8B6FD0" opacity="0.9">플라즈마</text>}

      {/* Ports */}
      <line x1="28" y1="45" x2="40" y2="45" stroke="#378ADD" strokeWidth="2.5" strokeLinecap="round" />
      <text x="10" y="48" fontSize="8" fill="var(--text-secondary)">가스</text>
      <line x1="240" y1="45" x2="252" y2="45" stroke="#993C1D" strokeWidth="2.5" strokeLinecap="round" />
      <text x="254" y="48" fontSize="8" fill="var(--text-secondary)">배기</text>

      {/* Health bar */}
      <rect x="60" y="198" width={160 * (health / 100)} height="7" rx="3.5"
        fill={health > 80 ? "#1d7a4e" : health > 60 ? "#b06c10" : "#c0392b"} />
      <rect x="60" y="198" width="160" height="7" rx="3.5" fill="none" stroke="var(--border-color)" strokeWidth="0.5" />
      <text x="140" y="220" textAnchor="middle" fontSize="9" fill="var(--text-secondary)">챔버 건강도 {health.toFixed(0)}%</text>
    </svg>
  );
}

function AlertPanel({ particleRisk, chamberHealth, uniformity }) {
  const alerts = [];
  if (particleRisk > 40) alerts.push({ level: "위험", msg: `파티클 리스크 ${particleRisk.toFixed(0)}% — PM 권고`, color: "#c0392b" });
  else if (particleRisk > 25) alerts.push({ level: "주의", msg: `파티클 리스크 상승 (${particleRisk.toFixed(0)}%)`, color: "#b06c10" });
  if (chamberHealth < 70) alerts.push({ level: "경고", msg: `챔버 건강도 저하 (${chamberHealth.toFixed(0)}%)`, color: "#c0392b" });
  if (uniformity < 90) alerts.push({ level: "주의", msg: `균일도 기준 미달 (${uniformity.toFixed(1)}%)`, color: "#b06c10" });
  if (alerts.length === 0) alerts.push({ level: "정상", msg: "모든 지표 정상 범위", color: "#1d7a4e" });

  return (
    <div style={{ borderRadius: "var(--radius-md)", border: "0.5px solid var(--border-color)", padding: "12px 16px", background: "var(--bg-secondary)" }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-secondary)", marginBottom: 8 }}>알림 패널</div>
      {alerts.map((a, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, padding: "4px 0", color: a.color }}>
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: a.color, flexShrink: 0 }} />
          <span style={{ fontWeight: 600, minWidth: 32 }}>[{a.level}]</span>
          <span style={{ color: "var(--text-primary)" }}>{a.msg}</span>
        </div>
      ))}
    </div>
  );
}

// ─── Main App ────────────────────────────────────────────────────────

export default function App() {
  const [params, setParams] = useState({
    temperature: PARAMS.temperature.default,
    pressure: PARAMS.pressure.default,
    gasFlow: PARAMS.gasFlow.default,
    power: PARAMS.power.default,
  });
  const [results, setResults] = useState(null);
  const [history, setHistory] = useState({ growthRate: [], uniformity: [], stress: [], roughness: [] });
  const [running, setRunning] = useState(false);
  const [cycleCount, setCycleCount] = useState(0);
  const intervalRef = useRef(null);
  const prevResults = useRef(null);

  const updatePhysics = useCallback(() => {
    const r = computePhysics(params.temperature, params.pressure, params.gasFlow, params.power);
    setResults(r);
    setHistory(prev => ({
      growthRate: [...prev.growthRate.slice(-39), r.growthRate],
      uniformity: [...prev.uniformity.slice(-39), r.uniformity],
      stress: [...prev.stress.slice(-39), r.stress],
      roughness: [...prev.roughness.slice(-39), r.roughness],
    }));
    setCycleCount(c => c + 1);
  }, [params]);

  useEffect(() => { updatePhysics(); }, []);

  useEffect(() => {
    if (running) {
      intervalRef.current = setInterval(updatePhysics, 1000);
    } else {
      clearInterval(intervalRef.current);
    }
    return () => clearInterval(intervalRef.current);
  }, [running, updatePhysics]);

  useEffect(() => { prevResults.current = results; }, [results]);

  const handleParam = (key, val) => {
    setParams(prev => ({ ...prev, [key]: parseFloat(val) }));
    if (!running) setTimeout(updatePhysics, 0);
  };

  const getTrend = (key) => {
    if (!results || !prevResults.current) return 0;
    const prev = prevResults.current[key];
    if (!prev || prev === 0) return 0;
    return ((results[key] - prev) / Math.abs(prev)) * 100;
  };

  if (!results) return null;

  return (
    <div style={{ fontFamily: "var(--font-sans)" }}>
      {/* Header */}
      <header style={{
        background: "var(--bg-primary)", borderRadius: "var(--radius-lg)",
        padding: "20px 24px", marginBottom: 16, border: "0.5px solid var(--border-color)",
        boxShadow: "var(--shadow-sm)",
      }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 12 }}>
          <div>
            <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0, letterSpacing: "-0.01em" }}>
              CVD 챔버 디지털 트윈
            </h1>
            <p style={{ fontSize: 13, color: "var(--text-secondary)", margin: "4px 0 0" }}>
              PECVD SiN 증착 공정 시뮬레이터 — 실시간 서로게이트 모델 기반
            </p>
            <p style={{ fontSize: 11, color: "var(--text-secondary)", margin: "2px 0 0", opacity: 0.7 }}>
              SPMDL @ SKKU · 반도체 소부장 AX 전략 보고서 시범 구현
            </p>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <span style={{
              fontSize: 12, color: "var(--text-secondary)",
              background: "var(--bg-secondary)", padding: "4px 10px", borderRadius: "var(--radius-sm)",
            }}>Cycle #{cycleCount}</span>
            <button onClick={() => setRunning(!running)} style={{
              padding: "8px 18px", fontSize: 13, fontWeight: 600, borderRadius: "var(--radius-sm)",
              background: running ? "#c0392b" : "var(--accent-blue)", color: "#fff",
              boxShadow: "var(--shadow-sm)",
            }}>
              {running ? "⏹ 정지" : "▶ 실시간 모니터링"}
            </button>
          </div>
        </div>
      </header>

      {/* Controls + Chamber Viz */}
      <div style={{
        display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16,
      }}>
        <div style={{
          background: "var(--bg-primary)", borderRadius: "var(--radius-lg)",
          padding: "20px 24px", border: "0.5px solid var(--border-color)",
          boxShadow: "var(--shadow-sm)",
        }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 16, color: "var(--accent-blue)" }}>공정 파라미터</div>
          {Object.entries(PARAMS).map(([key, cfg]) => (
            <div key={key} style={{ marginBottom: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--text-secondary)", marginBottom: 4 }}>
                <span>{cfg.label}</span>
                <span style={{ fontWeight: 600, color: "var(--text-primary)", fontVariantNumeric: "tabular-nums" }}>
                  {params[key].toFixed(key === "pressure" ? 1 : 0)} {cfg.unit}
                </span>
              </div>
              <input type="range" min={cfg.min} max={cfg.max} step={cfg.step || 1}
                value={params[key]} onChange={e => handleParam(key, e.target.value)} />
            </div>
          ))}
        </div>

        <div style={{
          background: "var(--bg-primary)", borderRadius: "var(--radius-lg)",
          padding: "20px 24px", border: "0.5px solid var(--border-color)",
          boxShadow: "var(--shadow-sm)", display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          <ChamberViz T={params.temperature} P={params.pressure} F={params.gasFlow} W={params.power} health={results.chamberHealth} />
        </div>
      </div>

      {/* Metrics Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: 16 }}>
        <MetricCard label="증착 속도" value={results.growthRate.toFixed(1)} unit="nm/min" trend={getTrend("growthRate")} />
        <MetricCard label="균일도" value={results.uniformity.toFixed(1)} unit="%"
          trend={getTrend("uniformity")}
          statusBadge={<StatusBadge value={results.uniformity} thresholds={[90, 95]} labels={["불량", "주의", "양호"]} />} />
        <MetricCard label="막 응력" value={Math.round(results.stress)} unit="MPa" trend={getTrend("stress")} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: 16 }}>
        <MetricCard label="표면 거칠기" value={results.roughness.toFixed(2)} unit="nm RMS" trend={getTrend("roughness")} />
        <MetricCard label="파티클 리스크" value={results.particleRisk.toFixed(0)} unit="%"
          trend={getTrend("particleRisk")}
          statusBadge={<StatusBadge value={100 - results.particleRisk} thresholds={[60, 75]} labels={["위험", "주의", "안전"]} />} />
        <MetricCard label="챔버 건강도" value={results.chamberHealth.toFixed(0)} unit="%"
          trend={getTrend("chamberHealth")}
          statusBadge={<StatusBadge value={results.chamberHealth} thresholds={[70, 85]} labels={["교체", "점검", "정상"]} />} />
      </div>

      {/* Trend Charts */}
      <div style={{
        display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 16,
      }}>
        {[
          { key: "growthRate", label: "증착 속도 추이", color: "#378ADD" },
          { key: "uniformity", label: "균일도 추이", color: "#1d7a4e" },
          { key: "stress", label: "막 응력 추이", color: "#D85A30" },
          { key: "roughness", label: "표면 거칠기 추이", color: "#6c3fa0" },
        ].map(({ key, label, color }) => (
          <div key={key} style={{
            background: "var(--bg-primary)", borderRadius: "var(--radius-md)",
            padding: "14px 16px", border: "0.5px solid var(--border-color)",
          }}>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 6, fontWeight: 500 }}>{label}</div>
            <MiniChart data={history[key]} color={color} />
          </div>
        ))}
      </div>

      {/* Alert Panel */}
      <AlertPanel particleRisk={results.particleRisk} chamberHealth={results.chamberHealth} uniformity={results.uniformity} />

      {/* Model Info */}
      <div style={{
        marginTop: 16, padding: "16px 20px", background: "var(--bg-primary)",
        borderRadius: "var(--radius-md)", border: "0.5px solid var(--border-color)",
        fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.7,
      }}>
        <div style={{ fontWeight: 600, marginBottom: 6, color: "var(--text-primary)", fontSize: 14 }}>모델 설명</div>
        이 시범 Digital Twin은 PECVD SiN 증착 공정의 서로게이트 모델입니다.
        실제 구현 시에는 COMSOL/Ansys 시뮬레이션 + 실측 데이터로 Physics-informed Neural Network(PINN)을
        학습시켜 더 정밀한 예측을 수행합니다. 현재 데모는 물리 기반 해석 함수와 가우시안 노이즈를
        결합하여 실시간 공정 변동을 모사합니다.
      </div>

      {/* Footer */}
      <footer style={{
        marginTop: 24, textAlign: "center", fontSize: 11, color: "var(--text-secondary)", opacity: 0.6,
      }}>
        Smart Process & Materials Design Lab (SPMDL) · 성균관대학교 화학공학/고분자공학부 · 2026
      </footer>
    </div>
  );
}
