import { NumberInput, SimpleGrid, Stack, Text } from '@mantine/core';

const TARGETS = [
  ['posts', 'Posts per week'],
  ['reels', 'Reels per week'],
  ['followersGained', 'Followers gained per week'],
  ['viewsPerReel', 'Views per reel'],
  ['leads', 'Leads per week'],
];

/** The marketing team's weekly goals, summed over all accounts; blank means no goal (judged on its trend). */
export function MarketingTab({ values, set, errors }) {
  const targets = values.marketingTargets;
  return (
    <Stack gap="md">
      <Text size="sm" c="var(--vs-muted)">
        Weekly goals for the whole team, all accounts together. Leave a goal blank to judge that number against its 4-week average instead. When an account is missing or new in the latest week, a number with a goal waits until every account has sent its numbers for two weeks running.
      </Text>
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        {TARGETS.map(([key, label]) => (
          <NumberInput
            key={key}
            label={label}
            min={0}
            max={1_000_000_000}
            allowDecimal={false}
            allowNegative={false}
            thousandSeparator=","
            placeholder="No goal"
            value={targets[key] ?? ''}
            onChange={(v) => set('marketingTargets', { ...targets, [key]: v === '' || v === null ? null : Number(v) })}
            error={errors[`marketingTargets.${key}`]}
          />
        ))}
      </SimpleGrid>
    </Stack>
  );
}
