import { Paper, Table, Text } from '@mantine/core';
import { count, crossesYear, weekLabel } from './marketingApi.js';

const plural = (n, one, many) => `${count(n)} ${n === 1 ? one : many}`;
const sum = (weeks, key) => weeks.reduce((s, w) => s + (w[key] ?? 0), 0);

/**
 * Do the leads the team reports turn into business? Reported leads beside the enquiries recorded
 * with source Instagram and the orders taken from them, week by week.
 */
export function WorthCheck({ worth }) {
  const { weeks, scope } = worth;
  const instagram = scope !== 'not_instagram';
  const withYear = crossesYear(weeks);
  const enquiries = plural(sum(weeks, 'enquiries'), 'Instagram enquiry', 'Instagram enquiries');
  const orders = plural(sum(weeks, 'orders'), 'order', 'orders');
  const line = instagram ? `${plural(sum(weeks, 'leadsReported'), 'lead reported', 'leads reported')} → ${enquiries} → ${orders}` : `${enquiries} → ${orders}`;
  return (
    <Paper component="section" aria-label="Worth check" withBorder radius="md" p="md" mb="lg">
      <h2 style={{ fontSize: 18, margin: 0 }}>Worth check</h2>
      <Text size="sm" c="var(--vs-muted)" mb="sm">
        Leads the team reported, against enquiries we recorded as coming from Instagram and the orders taken from them.
      </Text>
      <Text fw={600} fz={18} className="vs-figures" mb="sm">
        {line}
      </Text>
      {!instagram && (
        <Text size="sm" mb="sm" style={{ color: 'var(--vs-warn-text)' }}>
          This account is not an Instagram account, so its leads cannot be matched with enquiries. The enquiries and orders below are all Instagram ones.
        </Text>
      )}
      <div style={{ overflowX: 'auto' }}>
        <Table aria-label="Leads, enquiries and orders by week" withRowBorders>
          <Table.Thead>
            <Table.Tr>
              <Table.Th scope="col">Week of</Table.Th>
              {instagram && (
                <Table.Th scope="col" style={{ textAlign: 'right' }}>
                  Leads reported
                </Table.Th>
              )}
              <Table.Th scope="col" style={{ textAlign: 'right' }}>
                Instagram enquiries
              </Table.Th>
              <Table.Th scope="col" style={{ textAlign: 'right' }}>
                Orders
              </Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {weeks.map((w) => (
              <Table.Tr key={w.weekStart}>
                <Table.Td style={{ whiteSpace: 'nowrap' }}>{weekLabel(w.weekStart, withYear)}</Table.Td>
                {instagram && (
                  <Table.Td className="vs-figures" style={{ textAlign: 'right' }}>
                    {count(w.leadsReported)}
                  </Table.Td>
                )}
                <Table.Td className="vs-figures" style={{ textAlign: 'right' }}>
                  {count(w.enquiries)}
                </Table.Td>
                <Table.Td className="vs-figures" style={{ textAlign: 'right' }}>
                  {count(w.orders)}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </div>
    </Paper>
  );
}
