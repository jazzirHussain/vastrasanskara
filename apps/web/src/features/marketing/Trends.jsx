import { useState } from 'react';
import { Button, Group, Paper, SimpleGrid, Table, Text } from '@mantine/core';
import { LineChart } from '../../components/charts/LineChart.jsx';
import { count, crossesYear, weekLabel } from './marketingApi.js';

/** 'a', 'a and b', 'a, b and c'. */
const listText = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

const CHARTS = [
  ['totalFollowers', 'Total followers'],
  ['followersGained', 'Followers gained'],
  ['viewsPerReel', 'Views per reel'],
  ['leads', 'Leads'],
];

const COLUMNS = [
  ['totalFollowers', 'Total followers'],
  ['followersGained', 'Followers gained'],
  ['viewsPerReel', 'Views per reel'],
  ['leads', 'Leads'],
  ['posts', 'Posts'],
  ['reels', 'Reels'],
  ['accountCount', 'Accounts'],
];

const NOT_COMPARABLE = 'not comparable (accounts changed)';

const sameAccounts = (a, b) => a.accountCount === b.accountCount && (a.accounts ?? []).join() === (b.accounts ?? []).join();

/**
 * Weeks whose totals cannot be compared with the week before in the all-accounts view (`coverage`
 * given): the set of accounts changed (even one leaving as another joins), or (latest week) an
 * account is missing or new. Their sums are left out of the charts so a missing account does not
 * look like a collapse.
 */
export function changedWeeks(trend, coverage) {
  if (!coverage) return new Set();
  const skip = new Set(trend.filter((w, i) => i > 0 && !sameAccounts(w, trend[i - 1])).map((w) => w.weekStart));
  if (trend.length > 1 && (coverage.missing.length || coverage.new.length)) skip.add(trend.at(-1).weekStart);
  return skip;
}

/** Four line charts of the last 12 weeks, one number each (never two scales on one chart), with a table view. */
export function Trends({ trend, coverage }) {
  const withYear = crossesYear(trend);
  const skipped = changedWeeks(trend, coverage);
  const who = coverage
    ? [
        coverage.missing.length ? `${listText(coverage.missing)} sent no numbers for the latest week` : null,
        coverage.new.length ? `${listText(coverage.new)} ${coverage.new.length === 1 ? 'is' : 'are'} new` : null,
      ].filter(Boolean)
    : [];
  const skippedLabels = trend.filter((w) => skipped.has(w.weekStart)).map((w) => weekLabel(w.weekStart, withYear));
  const note = skipped.size
    ? `${who.length ? `${who.join(' and ')}. ` : ''}${skippedLabels.join(', ')} ${skippedLabels.length === 1 ? 'is' : 'are'} left out of the charts because the set of accounts changed; the table keeps the raw totals. Choose an account to see its own trend.`
    : null;
  const [table, setTable] = useState(false);
  return (
    <Paper component="section" aria-label="Trends" withBorder radius="md" p="md" mb="lg">
      <Group justify="space-between" align="center" mb="sm">
        <div>
          <h2 style={{ fontSize: 18, margin: 0 }}>Trends</h2>
          <Text size="sm" c="var(--vs-muted)">
            Last 12 weeks. Tap a week to see its figure.
          </Text>
        </div>
        <Button variant="subtle" size="sm" style={{ minHeight: 44 }} onClick={() => setTable((t) => !t)}>
          {table ? 'Show as charts' : 'Show as table'}
        </Button>
      </Group>
      {note && (
        <Text size="sm" mb="sm" style={{ color: 'var(--vs-warn-text)' }}>
          {note}
        </Text>
      )}
      {table ? (
        <div style={{ overflowX: 'auto' }}>
          <Table aria-label="Weekly numbers" withRowBorders striped={false}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th scope="col">Week of</Table.Th>
                {COLUMNS.map(([key, name]) => (
                  <Table.Th key={key} scope="col" style={{ textAlign: 'right' }}>
                    {name}
                  </Table.Th>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {trend.map((w) => (
                <Table.Tr key={w.weekStart}>
                  <Table.Td style={{ whiteSpace: 'nowrap' }}>{weekLabel(w.weekStart, withYear)}</Table.Td>
                  {COLUMNS.map(([key]) => (
                    <Table.Td key={key} className="vs-figures" style={{ textAlign: 'right' }}>
                      {count(w[key])}
                    </Table.Td>
                  ))}
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </div>
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="lg">
          {CHARTS.map(([key, name]) => (
            <LineChart
              key={key}
              label={name}
              title={`${name}, last 12 weeks`}
              points={trend.map((w) =>
                skipped.has(w.weekStart)
                  ? { label: weekLabel(w.weekStart, withYear), value: null, emptyText: NOT_COMPARABLE }
                  : { label: weekLabel(w.weekStart, withYear), value: w[key] },
              )}
              format={count}
            />
          ))}
        </SimpleGrid>
      )}
    </Paper>
  );
}
