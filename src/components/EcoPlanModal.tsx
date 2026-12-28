"use client";

import React, { useMemo, useState } from "react";

export interface SavedTip {
  key: string;
  text: string;
  domain: string;
  sdgCodes: string[];
  source: string;
  done: boolean;
  savedAt: number;
}

interface EcoPlanModalProps {
  open: boolean;
  initialTab: "plan" | "calc";
  tips: SavedTip[];
  onClose: () => void;
  onToggleDone: (key: string) => void;
  onRemoveTip: (key: string) => void;
  onClearDone: () => void;
}

// Verified reference benchmarks (displayed in Assumptions inside the UI)
const CEA_KG_CO2_PER_KWH = 0.675; // CEA CO2 Baseline Database v22.0 (Aug 2026), FY 2025-26 weighted average
const BEE_AC_SAVING_PER_DEG = 0.06; // BEE India: ~6% electricity saved per 1°C AC increase
const EPA_DRIP_LITERS_PER_YEAR = 11356; // US EPA WaterSense: >3,000 US gal/yr at 1 drip/sec
const EPA_SHOWER_LPM = 9.46; // US EPA WaterSense: 2.5 US gpm standard showerhead
const LED_WATTS_SAVED = 51; // 60W incandescent vs ~9W 800-lm LED

const formatNum = (n: number, decimals = 0) =>
  n.toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });

export default function EcoPlanModal({
  open,
  initialTab,
  tips,
  onClose,
  onToggleDone,
  onRemoveTip,
  onClearDone,
}: EcoPlanModalProps) {
  const [tab, setTab] = useState<"plan" | "calc">(initialTab);
  const [filter, setFilter] = useState<"all" | "todo" | "done">("all");
  const [copied, setCopied] = useState(false);

  // Sync tab when modal opens from a specific trigger
  React.useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  // Close on Escape
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Calculator inputs (all user-editable)
  const [ledCount, setLedCount] = useState(6);
  const [ledHours, setLedHours] = useState(5);
  const [acUnits, setAcUnits] = useState(1);
  const [acRaiseDeg, setAcRaiseDeg] = useState(2);
  const [acHours, setAcHours] = useState(6);
  const [acPowerKw, setAcPowerKw] = useState(1.2);
  const [tapCount, setTapCount] = useState(1);
  const [people, setPeople] = useState(4);
  const [showerMinSaved, setShowerMinSaved] = useState(3);
  const [tariffInr, setTariffInr] = useState(8);
  const [showAssumptions, setShowAssumptions] = useState(false);

  const doneCount = useMemo(() => tips.filter((t) => t.done).length, [tips]);
  const progressPct = tips.length ? Math.round((doneCount / tips.length) * 100) : 0;

  const filteredTips = useMemo(() => {
    if (filter === "todo") return tips.filter((t) => !t.done);
    if (filter === "done") return tips.filter((t) => t.done);
    return tips;
  }, [tips, filter]);

  const calc = useMemo(() => {
    const ledKwhMonth = (ledCount * LED_WATTS_SAVED * ledHours * 30) / 1000;
    const ledKwhYear = (ledCount * LED_WATTS_SAVED * ledHours * 365) / 1000;

    const acFactor = Math.min(0.36, acRaiseDeg * BEE_AC_SAVING_PER_DEG);
    const acKwhMonth = acUnits * acPowerKw * acHours * 30 * acFactor;
    const acKwhYear = acUnits * acPowerKw * acHours * 365 * acFactor;

    const tapLitersYear = tapCount * EPA_DRIP_LITERS_PER_YEAR;
    const tapLitersMonth = tapLitersYear / 12;

    const showerLitersMonth = people * showerMinSaved * EPA_SHOWER_LPM * 30;
    const showerLitersYear = people * showerMinSaved * EPA_SHOWER_LPM * 365;

    const monthlyKwh = ledKwhMonth + acKwhMonth;
    const yearlyKwh = ledKwhYear + acKwhYear;
    const monthlyLiters = tapLitersMonth + showerLitersMonth;
    const yearlyLiters = tapLitersYear + showerLitersYear;

    return {
      monthlyKwh,
      yearlyKwh,
      monthlyLiters,
      yearlyLiters,
      monthlyInr: monthlyKwh * tariffInr,
      yearlyInr: yearlyKwh * tariffInr,
      monthlyCo2Kg: monthlyKwh * CEA_KG_CO2_PER_KWH,
      yearlyCo2Kg: yearlyKwh * CEA_KG_CO2_PER_KWH,
    };
  }, [
    ledCount,
    ledHours,
    acUnits,
    acRaiseDeg,
    acHours,
    acPowerKw,
    tapCount,
    people,
    showerMinSaved,
    tariffInr,
  ]);

  const handleCopyPlan = async () => {
    if (!tips.length) return;
    const lines = [
      "My EcoAssist AI Action Plan",
      `Progress: ${doneCount}/${tips.length} completed`,
      "",
      ...tips.map((t) => {
        const mark = t.done ? "[x]" : "[ ]";
        const sdg = t.sdgCodes.length ? ` (${t.sdgCodes.join(", ")})` : "";
        return `${mark} ${t.text}${sdg}`;
      }),
    ];
    const text = lines.join("\n");
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  if (!open) return null;

  return (
    <div
      className="plan-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="My Eco Plan and Savings Calculator"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="plan-modal glass">
        <div className="plan-modal-header">
          <div>
            <h2 className="plan-modal-title">Eco Action Hub</h2>
            <p className="plan-modal-subtitle">
              Track verified tips and estimate household savings
            </p>
          </div>
          <button
            type="button"
            className="plan-close-btn"
            onClick={onClose}
            aria-label="Close Eco Action Hub"
          >
            {"\u00d7"}
          </button>
        </div>

        <div className="plan-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "plan"}
            className={`plan-tab${tab === "plan" ? " active" : ""}`}
            onClick={() => setTab("plan")}
          >
            My Eco Plan ({tips.length - doneCount} to do)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "calc"}
            className={`plan-tab${tab === "calc" ? " active" : ""}`}
            onClick={() => setTab("calc")}
          >
            Savings Calculator
          </button>
        </div>

        {tab === "plan" ? (
          <div className="plan-body">
            <div className="plan-progress-card">
              <div className="plan-progress-top">
                <span>
                  Completed <strong>{doneCount}</strong> of{" "}
                  <strong>{tips.length}</strong> saved tips
                </span>
                <span className="plan-pct">{progressPct}%</span>
              </div>
              <div className="plan-progress-track">
                <div
                  className="plan-progress-fill"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div className="plan-toolbar">
              <div className="plan-filters">
                {(["all", "todo", "done"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    className={`plan-filter-btn${filter === f ? " active" : ""}`}
                    onClick={() => setFilter(f)}
                  >
                    {f === "all" ? "All" : f === "todo" ? "To Do" : "Done"}
                  </button>
                ))}
              </div>
              <div className="plan-toolbar-actions">
                <button
                  type="button"
                  className="plan-action-btn"
                  onClick={handleCopyPlan}
                  disabled={!tips.length}
                >
                  {copied ? "Copied!" : "Copy Plan"}
                </button>
                <button
                  type="button"
                  className="plan-action-btn subtle"
                  onClick={onClearDone}
                  disabled={doneCount === 0}
                >
                  Clear done
                </button>
              </div>
            </div>

            {filteredTips.length === 0 ? (
              <div className="plan-empty">
                {tips.length === 0
                  ? 'No tips saved yet. Click "Save" next to any Practical Tip in chat to build your personal Eco Plan.'
                  : "No tips match this filter."}
              </div>
            ) : (
              <div className="plan-list">
                {filteredTips.map((tip) => (
                  <div
                    key={tip.key}
                    className={`plan-item${tip.done ? " done" : ""}`}
                  >
                    <input
                      type="checkbox"
                      checked={tip.done}
                      onChange={() => onToggleDone(tip.key)}
                      aria-label={`Mark tip completed: ${tip.text}`}
                    />
                    <div className="plan-item-content">
                      <span className="plan-item-text">{tip.text}</span>
                      <div className="plan-item-meta">
                        <span>{tip.domain}</span>
                        {tip.sdgCodes.length > 0 && (
                          <span>
                            {" \u00b7 "}
                            {tip.sdgCodes.join(", ")}
                          </span>
                        )}
                        {tip.source && (
                          <span>
                            {" \u00b7 "}
                            {tip.source}
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="plan-item-del"
                      onClick={() => onRemoveTip(tip.key)}
                      aria-label="Remove saved tip"
                      title="Remove tip"
                    >
                      {"\u00d7"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="plan-body">
            <div className="calc-disclaimer">
              Illustrative household estimates based on user inputs and standard
              benchmarks below — actual savings vary by appliance efficiency,
              usage habits, and local utility rates.
            </div>

            <div className="calc-kpi-grid">
              <div className="calc-kpi">
                <span className="calc-kpi-label">Electricity / year</span>
                <span className="calc-kpi-value">
                  {formatNum(calc.yearlyKwh, 0)} kWh
                </span>
                <span className="calc-kpi-sub">
                  ~{formatNum(calc.monthlyKwh, 1)} kWh / mo
                </span>
              </div>
              <div className="calc-kpi">
                <span className="calc-kpi-label">Water / year</span>
                <span className="calc-kpi-value">
                  {formatNum(calc.yearlyLiters, 0)} L
                </span>
                <span className="calc-kpi-sub">
                  ~{formatNum(calc.monthlyLiters, 0)} L / mo
                </span>
              </div>
              <div className="calc-kpi">
                <span className="calc-kpi-label">Power Bill / year</span>
                <span className="calc-kpi-value">
                  {"\u20b9"}
                  {formatNum(calc.yearlyInr, 0)}
                </span>
                <span className="calc-kpi-sub">
                  ~{"\u20b9"}
                  {formatNum(calc.monthlyInr, 0)} / mo at {"\u20b9"}
                  {tariffInr}/kWh
                </span>
              </div>
              <div className="calc-kpi accent">
                <span className="calc-kpi-label">CO{"\u2082"} avoided / year</span>
                <span className="calc-kpi-value">
                  {formatNum(calc.yearlyCo2Kg, 0)} kg
                </span>
                <span className="calc-kpi-sub">
                  ~{formatNum(calc.monthlyCo2Kg, 1)} kg / mo
                </span>
              </div>
            </div>

            <div className="calc-grid">
              <label className="calc-field">
                <div className="calc-field-top">
                  <span>60W bulbs swapped to ~9W LED</span>
                  <strong>{ledCount} bulbs</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={20}
                  value={ledCount}
                  onChange={(e) => setLedCount(Number(e.target.value))}
                />
              </label>

              <label className="calc-field">
                <div className="calc-field-top">
                  <span>Bulb usage per day</span>
                  <strong>{ledHours} hrs</strong>
                </div>
                <input
                  type="range"
                  min={1}
                  max={12}
                  value={ledHours}
                  onChange={(e) => setLedHours(Number(e.target.value))}
                />
              </label>

              <label className="calc-field">
                <div className="calc-field-top">
                  <span>AC units adjusted</span>
                  <strong>{acUnits} units</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={4}
                  value={acUnits}
                  onChange={(e) => setAcUnits(Number(e.target.value))}
                />
              </label>

              <label className="calc-field">
                <div className="calc-field-top">
                  <span>AC temperature increase</span>
                  <strong>+{acRaiseDeg}°C</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={6}
                  value={acRaiseDeg}
                  onChange={(e) => setAcRaiseDeg(Number(e.target.value))}
                />
              </label>

              <label className="calc-field">
                <div className="calc-field-top">
                  <span>AC usage per day</span>
                  <strong>{acHours} hrs</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={16}
                  value={acHours}
                  onChange={(e) => setAcHours(Number(e.target.value))}
                />
              </label>

              <label className="calc-field">
                <div className="calc-field-top">
                  <span>Dripping taps fixed (1 drip/sec)</span>
                  <strong>{tapCount} taps</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={5}
                  value={tapCount}
                  onChange={(e) => setTapCount(Number(e.target.value))}
                />
              </label>

              <label className="calc-field">
                <div className="calc-field-top">
                  <span>People taking showers</span>
                  <strong>{people}</strong>
                </div>
                <input
                  type="range"
                  min={1}
                  max={8}
                  value={people}
                  onChange={(e) => setPeople(Number(e.target.value))}
                />
              </label>

              <label className="calc-field">
                <div className="calc-field-top">
                  <span>Shower time cut per person/day</span>
                  <strong>{showerMinSaved} min</strong>
                </div>
                <input
                  type="range"
                  min={0}
                  max={12}
                  value={showerMinSaved}
                  onChange={(e) => setShowerMinSaved(Number(e.target.value))}
                />
              </label>

              <label className="calc-field compact">
                <span>Electricity tariff ({"\u20b9"}/kWh, editable)</span>
                <input
                  type="number"
                  min={1}
                  max={25}
                  step={0.5}
                  value={tariffInr}
                  onChange={(e) =>
                    setTariffInr(Math.max(0, Number(e.target.value) || 0))
                  }
                />
              </label>

              <label className="calc-field compact">
                <span>Assumed AC avg. draw (kW, editable)</span>
                <input
                  type="number"
                  min={0.4}
                  max={3}
                  step={0.1}
                  value={acPowerKw}
                  onChange={(e) =>
                    setAcPowerKw(Math.max(0, Number(e.target.value) || 0))
                  }
                />
              </label>
            </div>

            <button
              type="button"
              className="calc-assumptions-toggle"
              onClick={() => setShowAssumptions((v) => !v)}
            >
              {showAssumptions ? "Hide" : "Show"} formulas & reference sources{" "}
              {showAssumptions ? "\u25be" : "\u25b8"}
            </button>

            {showAssumptions && (
              <ul className="calc-assumptions-list">
                <li>
                  <strong>CO{"\u2082"} factor:</strong> 0.675 kg CO{"\u2082"}/kWh
                  (CEA CO{"\u2082"} Baseline Database v22.0, Aug 2026, FY 2025-26
                  all-India weighted average).
                </li>
                <li>
                  <strong>AC savings:</strong> ~6% electricity saved per 1°C
                  increase (BEE, Ministry of Power). Average compressor draw (default
                  1.2 kW) is an editable assumption.
                </li>
                <li>
                  <strong>LED swap:</strong> 51 W delta per bulb (60 W incandescent
                  vs. ~9 W 800-lumen LED; US DOE FEMP lists 5.9–10.5 W LEDs).
                </li>
                <li>
                  <strong>Dripping tap:</strong> ~11,356 L/year per tap at 1
                  drip/sec (US EPA WaterSense benchmark: &gt;3,000 US gallons/year).
                </li>
                <li>
                  <strong>Shower saving:</strong> ~9.46 L/min (US EPA WaterSense
                  standard showerhead rate of 2.5 US gpm).
                </li>
                <li>
                  <strong>Bill estimate:</strong> Applies your editable {"\u20b9"}
                  /kWh tariff strictly to electricity saved (water billing varies
                  by locality and is excluded).
                </li>
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}