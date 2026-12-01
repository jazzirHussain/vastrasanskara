import { Paper, SimpleGrid, Text } from '@mantine/core';
import { IconAlertTriangle, IconArrowDownRight, IconArrowRight, IconArrowUpRight, IconCircleCheck, IconCircleDashed, IconCircleX } from '@tabler/icons-react';
import { STATUS, VERDICT_WORDS, count, verdictTone } from './marketingApi.js';

const STATUS_ICONS = { on_track: IconCircleCheck, slipping: IconAlertTriangle, off_track: IconCircleX, no_data: IconCircleDashed };

/** 'Up 3 on last week' / 'Down 1 on last week' / 'Same as last week'. */
function changeText(value, previous) {
  if (value === null || previous === null || previous === undefined) return null;
  const diff = value - previous;
  if (diff === 0) return { direction: 'same', text: 'Same as last week' };
  return { direction: diff > 0 ? 'up' : 'down', text: `${diff > 0 ? 'Up' : 'Down'} ${count(Math.abs(diff))} on last week` };
}

/** The API's reason with its figures grouped and rounded ('2157.5' → '2,158'); dates are left alone. */
export const readableReason = (reason) => reason.replace(/(?<![\d-])\d+(?:\.\d+)?(?![\d-])/g, (n) => count(Number(n)));

const ARROWS = { up: IconArrowUpRight, down: IconArrowDownRight, same: IconArrowRight };

/** The status word with its icon in the status colour (never colour alone). */
export function StatusLabel({ status, words }) {
  const Icon = STATUS_ICONS[status] ?? IconCircleDashed;
  const { label, colour } = STATUS[status] ?? STATUS.no_data;
  return (
    <Text span size="sm" fw={600} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <Icon size={18} color={status === 'no_data' ? 'var(--vs-muted)' : colour} aria-hidden />
      {words ?? label}
    </Text>
  );
}

/** The one-line answer: are the marketing team gaining worth this week. */
export function Verdict({ verdict, latestWeek, scoring }) {
  const tone = verdictTone(verdict);
  return (
    <Paper
      component="section"
      aria-label="Verdict"
      data-tone={tone}
      withBorder
      radius="md"
      p="md"
      mb="lg"
      style={{ borderLeft: `6px solid ${STATUS[tone].colour}`, background: 'var(--vs-card)' }}
    >
      <StatusLabel status={tone} words={VERDICT_WORDS[tone]} />
      <Text fw={600} mt={4} lh={1.3} className="vs-display" style={{ fontSize: 'clamp(17px, 2.4vw, 20px)' }}>
        {verdict.text}
      </Text>
      {scoring === 'trend_only' && (
        <Text size="sm" c="var(--vs-muted)" mt={4}>
          Goals are for all accounts together, so this account is judged against its own 4-week average.
        </Text>
      )}
      {latestWeek && (
        <Text size="sm" c="var(--vs-muted)" mt={4}>
          Week starting {new Date(`${latestWeek}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}
        </Text>
      )}
    </Paper>
  );
}

/** One number of the latest week: value, change, 4-week average, goal and its status. */
function MetricCard({ item }) {
  const { label, colour } = STATUS[item.status] ?? STATUS.no_data;
  const change = changeText(item.value, item.previous);
  const Arrow = change && ARROWS[change.direction];
  return (
    <Paper
      component="article"
      aria-label={item.label}
      data-status={item.status}
      withBorder
      radius="md"
      p="sm"
      style={{ borderLeftWidth: 4, borderLeftStyle: 'solid', borderLeftColor: colour }}
    >
      <Text size="sm" c="var(--vs-muted)">
        {item.label}
      </Text>
      <Text fw={600} fz={26} lh={1.25} className="vs-figures">
        {count(item.value)}
      </Text>
      {change && (
        <Text size="xs" c="var(--vs-muted)" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <Arrow size={14} aria-hidden />
          {change.text}
        </Text>
      )}
      {item.avg4 !== null && item.avg4 !== undefined && (
        <Text size="xs" c="var(--vs-muted)" className="vs-figures">
          {`4-week average ${count(item.avg4)}`}
        </Text>
      )}
      {item.target !== null && item.target !== undefined && (
        <Text size="xs" fw={600} className="vs-figures">
          {`Goal ${count(item.target)}`}
        </Text>
      )}
      <div style={{ marginTop: 8 }}>
        <StatusLabel status={item.status} words={label} />
      </div>
      <Text size="xs" c="var(--vs-muted)">
        {readableReason(item.reason)}
      </Text>
    </Paper>
  );
}

/** A card per scorecard number, in the API's order. */
export function Scorecard({ items }) {
  return (
    <SimpleGrid cols={{ base: 2, md: 3 }} spacing="sm" mb="lg">
      {items.map((item) => (
        <MetricCard key={item.metric} item={item} />
      ))}
    </SimpleGrid>
  );
}
