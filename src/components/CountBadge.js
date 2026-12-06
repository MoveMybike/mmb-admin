import React from 'react';

// Premium green count badge shown after a table title, e.g. "ALL Bookings [1,245]".
// Gradient fill, light inner ring, soft green glow; it pops briefly whenever the count changes.
// Round for short numbers, a pill for long ones.

const STYLE_ID = 'count-badge-styles';
const CSS = `
.count-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  height: 28px;
  padding: 0 10px;
  margin-left: 10px;
  border-radius: 999px;
  background: linear-gradient(135deg, #34d399 0%, #10b981 45%, #047857 100%);
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  letter-spacing: 0.3px;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  vertical-align: middle;
  text-shadow: 0 1px 1px rgba(4, 120, 87, 0.45);
  box-shadow:
    inset 0 0 0 1.5px rgba(255, 255, 255, 0.45),
    inset 0 1px 0 rgba(255, 255, 255, 0.35),
    0 2px 6px rgba(16, 185, 129, 0.35),
    0 6px 14px -4px rgba(4, 120, 87, 0.45);
  cursor: default;
  user-select: none;
  transition: transform 0.15s ease, box-shadow 0.15s ease;
}
.count-badge:hover {
  transform: translateY(-1px);
  box-shadow:
    inset 0 0 0 1.5px rgba(255, 255, 255, 0.55),
    inset 0 1px 0 rgba(255, 255, 255, 0.4),
    0 4px 10px rgba(16, 185, 129, 0.45),
    0 10px 20px -6px rgba(4, 120, 87, 0.5);
}
.count-badge--pop { animation: count-badge-pop 0.35s ease-out; }
@keyframes count-badge-pop {
  0%   { transform: scale(0.85); }
  60%  { transform: scale(1.08); }
  100% { transform: scale(1); }
}
@media (prefers-reduced-motion: reduce) {
  .count-badge, .count-badge--pop { animation: none; transition: none; }
}
`;

// Adds the stylesheet once per page.
const ensureStyles = () => {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  document.head.appendChild(el);
};

const CountBadge = ({ count }) => {
  ensureStyles();
  const n = Number(count || 0);
  const text = n.toLocaleString('en-IN');
  return (
    // key = count: the element is re-created when the number changes, which replays the pop.
    <span key={n} className="count-badge count-badge--pop" title={`${text} total`} aria-label={`${text} total`}>
      {text}
    </span>
  );
};

export default CountBadge;
