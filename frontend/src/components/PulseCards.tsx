import type { ScanResponse } from '../types';

interface PulseCardsProps {
  scan: ScanResponse;
}

function RadialGauge({
  value,
  max,
  color,
}: {
  value: number;
  max: number;
  color: string;
}) {
  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const pct = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const dashOffset = circumference * (1 - pct);

  return (
    <svg width="58" height="58" viewBox="0 0 58 58" aria-hidden="true" style={{ flexShrink: 0 }}>
      <circle
        cx="29"
        cy="29"
        r={radius}
        fill="none"
        stroke="rgba(148, 163, 184, 0.16)"
        strokeWidth="5"
      />
      <circle
        cx="29"
        cy="29"
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
        transform="rotate(-90 29 29)"
      />
      <text
        x="29"
        y="33"
        textAnchor="middle"
        fill="#e2e8f0"
        fontSize="11"
        fontWeight="700"
      >
        {Math.round(pct * 100)}%
      </text>
    </svg>
  );
}

export function PulseCards({ scan }: PulseCardsProps) {
  const total = Math.max(1, scan.features.length);

  return (
    <section aria-label="Pulse numbers" className="pulse-grid">
      <div className="pulse-card pulse-card-verified" data-testid="pulse-verified">
        <div>
          <div className="pulse-label">Features Verified Working</div>
          <div className="pulse-value" style={{ color: '#4ade80' }}>
            {scan.pulse_verified}
          </div>
          <div className="subtitle">Tested on live site via Playwright</div>
        </div>
        <RadialGauge value={scan.pulse_verified} max={total} color="#22c55e" />
      </div>

      <div className="pulse-card pulse-card-traced" data-testid="pulse-traced">
        <div>
          <div className="pulse-label">Features Traced to Code</div>
          <div className="pulse-value" style={{ color: '#38bdf8' }}>
            {scan.pulse_traced}
          </div>
          <div className="subtitle">UI action → function → route/table</div>
        </div>
        <RadialGauge value={scan.pulse_traced} max={total} color="#38bdf8" />
      </div>

      <div className="pulse-card pulse-card-viva" data-testid="pulse-viva">
        <div>
          <div className="pulse-label">Viva Questions Answered Correctly</div>
          <div className="pulse-value" style={{ color: '#a78bfa' }}>
            {scan.pulse_viva}
          </div>
          <div className="subtitle">Understanding check from project graph</div>
        </div>
        <RadialGauge value={scan.pulse_viva} max={Math.max(1, scan.pulse_viva || 1)} color="#a78bfa" />
      </div>
    </section>
  );
}
