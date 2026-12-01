import { Link } from 'react-router-dom';
import { Anchor, Loader, Text } from '@mantine/core';
import { StatusLabel } from '../../marketing/Scorecard.jsx';
import { STATUS, useMarketingSummary, verdictTone } from '../../marketing/marketingApi.js';
import { TileCard } from './TileCard.jsx';

const TONE_WORDS = { on_track: 'All goals met', slipping: 'Some goals missed', off_track: 'Needs attention', no_data: 'Not scored yet' };

/** Home: the marketing verdict for the latest uploaded week, linking to the Marketing page. */
export function MarketingTile() {
  const summary = useMarketingSummary('');
  const data = summary.data;
  const tone = data ? verdictTone(data.verdict) : 'no_data';
  return (
    <TileCard title="Marketing" explain="Is the marketing team on track this week?" tile={summary.error ? { error: true } : null}>
      {summary.isPending && <Loader size="sm" />}
      {data && (
        <div data-testid="marketing-tone" data-tone={tone} style={{ borderLeft: `4px solid ${STATUS[tone].colour}`, paddingLeft: 12 }}>
          <StatusLabel status={tone} words={TONE_WORDS[tone]} />
          <Text fw={600} mt={2}>
            {data.latestWeek ? data.verdict.text : 'No weeks uploaded yet.'}
          </Text>
        </div>
      )}
      <Anchor component={Link} to="/marketing" size="sm" mt="sm" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>
        Open Marketing
      </Anchor>
    </TileCard>
  );
}
