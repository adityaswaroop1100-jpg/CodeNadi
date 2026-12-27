// Sidebar.tsx
import { motion, useReducedMotion } from 'motion/react';
import {
  BookOpen,
  House,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  SquarePlay,
  Trophy,
} from 'lucide-react';
import VenomSkin from './VenomSkin';
import './sidebar.css';

const items = [
  ['Home', House],
  ['Scans', Layers],
  ['Playground', SquarePlay],
  ['Quizzes', Trophy],
  ['Learn', BookOpen],
  ['Settings', Settings],
] as const;

type Props = {
  logo: string;
  active: string;
  scans?: number;
  quizzes?: number;
  collapsed?: boolean;
  mobileOpen?: boolean;
  onToggleCollapse?: () => void;
  onSelect: (name: string) => void;
  onPrivacy: () => void;
};

export default function Sidebar({
  logo,
  active,
  scans = 0,
  quizzes = 0,
  collapsed = false,
  mobileOpen = false,
  onToggleCollapse,
  onSelect,
  onPrivacy,
}: Props) {
  const still = useReducedMotion();
  return (
    <aside
      className={`sb sidebar ${collapsed ? 'sb-collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}
      aria-label="Primary navigation"
    >
      <VenomSkin />
      <div className="sb-logo">
        <img src={logo} alt="" />
        {!collapsed && (
          <div className="sb-brand">
            Code<span>Nadi</span>
          </div>
        )}
        {onToggleCollapse && (
          <button
            type="button"
            className="sb-collapse-btn"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={onToggleCollapse}
          >
            {collapsed ? <PanelLeftOpen size={16} strokeWidth={1.7} /> : <PanelLeftClose size={16} strokeWidth={1.7} />}
          </button>
        )}
      </div>

      <nav>
        {items.map(([name, Icon]) => {
          const isActive = active.toLowerCase() === name.toLowerCase();
          return (
            <button
              key={name}
              type="button"
              onClick={() => onSelect(name)}
              aria-current={isActive ? 'page' : undefined}
              title={collapsed ? name : undefined}
            >
              {isActive && (
                <motion.i
                  layoutId="pill"
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                />
              )}
              <Icon size={20} strokeWidth={1.7} />
              {!collapsed && <b>{name}</b>}
              {!collapsed && name === 'Scans' && scans > 0 && <em>{scans}</em>}
              {!collapsed && name === 'Quizzes' && quizzes > 0 && <em>{quizzes}</em>}
            </button>
          );
        })}
      </nav>

      {!collapsed && (
        <svg className="sb-pulse" viewBox="0 0 200 60" aria-hidden>
          <path d="M0 30H60l10-8 10 26 14-42 12 34 8-10h86" />
          {!still && (
            <motion.path
              className="live"
              d="M0 30H60l10-8 10 26 14-42 12 34 8-10h86"
              initial={{ pathLength: 0.2, pathOffset: 0 }}
              animate={{ pathOffset: 0.8 }}
              transition={{ duration: 2.4, repeat: Infinity, ease: 'linear' }}
            />
          )}
        </svg>
      )}

      {!collapsed && (
        <div className="sb-note">
          <strong>
            <ShieldCheck size={18} />
            Static-only engine
          </strong>
          <p>Zero repo code execution. Cloned files and test passwords are deleted after every run.</p>
          <button type="button" onClick={onPrivacy}>
            Privacy policy
          </button>
        </div>
      )}
    </aside>
  );
}
