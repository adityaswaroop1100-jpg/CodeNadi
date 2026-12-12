import { useMemo, useState } from 'react';
import type { GraphEdge, GraphNode } from '../types';

interface VisualGraphCanvasProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

const COLUMN_CONFIG: Record<string, { col: number; title: string; color: string }> = {
  route: { col: 0, title: 'Routes / Pages', color: '#38bdf8' },
  component: { col: 0, title: 'UI & Components', color: '#38bdf8' },
  handler: { col: 1, title: 'UI Handlers', color: '#22c55e' },
  function: { col: 2, title: 'Functions', color: '#a78bfa' },
  api_route: { col: 3, title: 'APIs & Tables', color: '#f59e0b' },
  table: { col: 3, title: 'APIs & Tables', color: '#f59e0b' },
  auth_action: { col: 3, title: 'APIs & Tables', color: '#ec4899' },
};

export function VisualGraphCanvas({ nodes, edges }: VisualGraphCanvasProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const layout = useMemo(() => {
    const cols: Record<number, GraphNode[]> = { 0: [], 1: [], 2: [], 3: [] };
    for (const n of nodes) {
      const cfg = COLUMN_CONFIG[n.node_type];
      if (!cfg) continue;
      if (cols[cfg.col].length < 7) {
        cols[cfg.col].push(n);
      }
    }

    const colX = [105, 315, 525, 735];
    const positions: Record<string, { x: number; y: number; color: string; node: GraphNode }> = {};

    let maxRows = 1;
    for (const c of [0, 1, 2, 3]) {
      maxRows = Math.max(maxRows, cols[c].length);
    }

    const height = Math.max(240, maxRows * 52 + 64);

    for (const c of [0, 1, 2, 3]) {
      const list = cols[c];
      const spacing = (height - 64) / Math.max(1, list.length);
      list.forEach((node, idx) => {
        const cfg = COLUMN_CONFIG[node.node_type];
        positions[node.node_key] = {
          x: colX[c],
          y: 48 + spacing * idx + spacing / 2,
          color: cfg ? cfg.color : '#38bdf8',
          node,
        };
      });
    }

    const visibleEdges = edges.filter(
      (e) => positions[e.source_key] && positions[e.target_key],
    );

    return { positions, visibleEdges, height };
  }, [nodes, edges]);

  if (nodes.length === 0) {
    return null;
  }

  return (
    <div className="graph-canvas-wrap">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
        <div>
          <div className="section-tag">Interactive Knowledge Graph</div>
          <strong style={{ fontSize: '0.98rem' }}>
            Live Code Topology ({Object.keys(layout.positions).length} shown of {nodes.length} nodes · {edges.length} edges)
          </strong>
        </div>
        <div style={{ display: 'flex', gap: 12, fontSize: '0.75rem', color: 'var(--muted)' }}>
          <span><span className="legend-dot" style={{ background: '#38bdf8' }} />UI / Route</span>
          <span><span className="legend-dot" style={{ background: '#22c55e' }} />Handler</span>
          <span><span className="legend-dot" style={{ background: '#a78bfa' }} />Function</span>
          <span><span className="legend-dot" style={{ background: '#f59e0b' }} />API / Table</span>
        </div>
      </div>

      <svg
        viewBox={`0 0 840 ${layout.height}`}
        width="100%"
        height={layout.height}
        role="img"
        aria-label="Project knowledge graph visualization"
        style={{ minWidth: 640, display: 'block' }}
      >
        <defs>
          <filter id="nodeHalo" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Column headers */}
        <text x="105" y="24" textAnchor="middle" fill="#64748b" fontSize="10" fontWeight="700">UI / ROUTES</text>
        <text x="315" y="24" textAnchor="middle" fill="#64748b" fontSize="10" fontWeight="700">HANDLERS</text>
        <text x="525" y="24" textAnchor="middle" fill="#64748b" fontSize="10" fontWeight="700">FUNCTIONS</text>
        <text x="735" y="24" textAnchor="middle" fill="#64748b" fontSize="10" fontWeight="700">APIS &amp; TABLES</text>

        {/* Curved Bezier edges */}
        {layout.visibleEdges.map((edge, idx) => {
          const src = layout.positions[edge.source_key];
          const dst = layout.positions[edge.target_key];
          const isHighlighted = hoveredKey === edge.source_key || hoveredKey === edge.target_key;
          const midX = (src.x + dst.x) / 2;
          const d = `M ${src.x + 68} ${src.y} C ${midX} ${src.y}, ${midX} ${dst.y}, ${dst.x - 68} ${dst.y}`;
          return (
            <path
              key={`${edge.source_key}-${edge.target_key}-${idx}`}
              d={d}
              fill="none"
              stroke={isHighlighted ? '#38bdf8' : 'rgba(148, 163, 184, 0.24)'}
              strokeWidth={isHighlighted ? 2.4 : 1.4}
              className={isHighlighted ? 'svg-flow-line' : undefined}
            />
          );
        })}

        {/* Graph nodes */}
        {Object.entries(layout.positions).map(([key, item]) => {
          const isHovered = hoveredKey === key;
          const shortLabel =
            item.node.label.length > 16 ? `${item.node.label.slice(0, 15)}…` : item.node.label;
          return (
            <g
              key={key}
              onMouseEnter={() => setHoveredKey(key)}
              onMouseLeave={() => setHoveredKey(null)}
              style={{ cursor: 'pointer' }}
              filter={isHovered ? 'url(#nodeHalo)' : undefined}
            >
              <rect
                x={item.x - 68}
                y={item.y - 16}
                width="136"
                height="32"
                rx="8"
                fill={isHovered ? '#1e293b' : '#0b1222'}
                stroke={item.color}
                strokeOpacity={isHovered ? 1 : 0.6}
                strokeWidth={isHovered ? 2 : 1.2}
              />
              <circle cx={item.x - 54} cy={item.y} r="4" fill={item.color} />
              <text
                x={item.x - 44}
                y={item.y + 4}
                fill="#f1f5f9"
                fontSize="11"
                fontWeight="600"
              >
                {shortLabel}
              </text>
              <title>
                {`${item.node.node_type}: ${item.node.label} (${item.node.file_path || 'n/a'}:${item.node.line_number ?? 0})`}
              </title>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
