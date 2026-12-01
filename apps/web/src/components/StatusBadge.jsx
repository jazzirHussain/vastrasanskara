import { theme, tokens } from '../theme.js';

const STATUSES = {
  active: ['Active', 'indigo'],
  on_hold: ['On hold', 'haldi'],
  completed: ['Completed', 'neem'],
  cancelled: ['Cancelled', 'muted'],
  in_progress: ['In progress', 'indigo'],
  ready: ['Ready', 'neem'],
  picked_up: ['Picked up', 'neem'],
  rejected: ['Rejected', 'kumkum'],
  rush: ['Rush', 'haldi'],
  late: ['Late', 'kumkum'],
  tight: ['Tight schedule', 'haldi'],
  inactive: ['Inactive', 'muted'],
  batch: ['Batch', 'indigo'],
  with_vendor: ['With vendor', 'haldi'],
  alteration: ['Alteration open', 'haldi'],
  draft: ['Quotation', 'muted'],
  unpaid: ['Unpaid', 'haldi'],
  part_paid: ['Part paid', 'haldi'],
  paid: ['Paid', 'neem'],
  overdue: ['Overdue', 'kumkum'],
};

const { heritage, bronze, sage, kumkum } = theme.colors;
// Text on a light tint of the same hue; small text uses shade 8 where shade 6 would fail AA.
const TINTS = {
  indigo: [heritage[6], heritage[1]],
  haldi: [bronze[8], 'var(--vs-warn-bg)'],
  neem: [sage[8], sage[1]],
  kumkum: [kumkum[6], kumkum[0]],
  muted: [tokens.muted, tokens.rule],
};

/** Order, garment and bill statuses and flags (rush, late, tight), coloured by meaning. */
export function StatusBadge({ status, label }) {
  const [text, tone] = STATUSES[status] ?? [status, 'muted'];
  const [color, background] = TINTS[tone];
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '2px 8px 2px 7px',
        borderRadius: 6,
        background,
        color,
        fontSize: 13,
        fontWeight: 600,
        lineHeight: '20px',
        whiteSpace: 'nowrap',
      }}
    >
      <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: '50%', background: color }} />
      {label ?? text}
    </span>
  );
}
