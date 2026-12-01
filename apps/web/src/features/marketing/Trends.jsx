import { useState } from 'react';
import { Button, Group, Paper, SimpleGrid, Table, Text } from '@mantine/core';
import { LineChart } from '../../components/charts/LineChart.jsx';
import { count, weekLabel } from './marketingApi.js';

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
  ['handleCount', 'Accounts'],
];

/** Four line charts of the last 12 weeks, one number each (never two scales on one chart), with a table view. */
export function Trends({ trend, coverage }) {
  const changed = [...(coverage?.missing ?? []), ...(coverage?.new ?? [])].length > 0;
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
      {changed && (
        <Text size="sm" mb="sm" style={{ color: 'var(--vs-warn-text)' }}>
          {[
            coverage.missing.length ? `${coverage.missing.join(', ')} sent no numbers for the latest week` : null,
            coverage.new.length ? `${coverage.new.join(', ')} ${coverage.new.length === 1 ? 'is' : 'are'} new` : null,
          ]
            .filter(Boolean)
            .join(' and ')}
          , so the latest totals below are not like for like with earlier weeks. Choose an account to see its own trend.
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
                  <Table.Td style={{ whiteSpace: 'nowrap' }}>{weekLabel(w.weekStart)}</Table.Td>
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
              points={trend.map((w) => ({ label: weekLabel(w.weekStart), value: w[key] }))}
              format={count}
            />
          ))}
        </SimpleGrid>
      )}
    </Paper>
  );
}
