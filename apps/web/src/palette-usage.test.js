import { describe, expect, it } from 'vitest';
import pickups from './features/dashboard/tiles/PickupsTile.jsx?raw';
import reports from './features/reports/ReportsPage.jsx?raw';
import stageThread from './components/StageThread.jsx?raw';
import newOrder from './features/orders/NewOrderPage.jsx?raw';
import statusBadge from './components/StatusBadge.jsx?raw';

// Source-level checks for palette rules that are awkward to observe through the DOM.
describe('palette usage', () => {
  it('uses red only for errors, overdue and cancel', () => {
    expect(statusBadge).toMatch(/rush: \['Rush', '(haldi|indigo)'\]/);
    expect(pickups).toMatch(/unpaid: \['Not paid', 'haldi'\]/);
  });

  it('has no hard-coded tint hex in the status badge', () => {
    expect(statusBadge).not.toMatch(/#F1E4CC/i);
  });

  it('shows the Reports button legibly on the heritage panel', () => {
    expect(reports).toMatch(/<Button[^>]*variant="white"/s);
    expect(reports).not.toMatch(/<Button[^>]*color="haldi"/s);
  });

  it('draws timeline knots with the card colour and a visible upcoming stroke', () => {
    for (const src of [stageThread, newOrder]) {
      expect(src).not.toMatch(/#fff\b/i);
      expect(src).not.toMatch(/stroke=\{?["']?(COLORS\.rule|var\(--vs-rule\))/);
    }
  });
});
