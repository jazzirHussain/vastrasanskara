import { Link, useSearchParams } from 'react-router-dom';
import { Alert, Button, Group, Loader, NativeSelect, Stack } from '@mantine/core';
import { IconUpload } from '@tabler/icons-react';
import { useAuth } from '../../auth/AuthContext.js';
import { EmptyState } from '../../components/EmptyState.jsx';
import { PageHeader } from '../../components/PageHeader.jsx';
import { messageFor } from '../../lib/errorMessages.js';
import { useMarketingSummary } from './marketingApi.js';
import { Scorecard, Verdict } from './Scorecard.jsx';
import { Trends } from './Trends.jsx';
import { WorthCheck } from './WorthCheck.jsx';

const ROUTINE =
  'Every Monday, the marketing team fills the weekly sheet: one row per account with last week’s posts, reels, followers, reel views and leads. Upload it here and this page shows at a glance whether marketing is on track.';

/** The marketing team at a glance: the verdict, a card per number, the worth check and trends. */
export function MarketingPage() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const account = params.get('account') ?? '';
  const summary = useMarketingSummary(account);
  const data = summary.data;
  const upload = can('marketing.write') && (
    <Button component={Link} to="/marketing/upload" leftSection={<IconUpload size={18} aria-hidden />}>
      Upload a week
    </Button>
  );
  const empty = data && !data.latestWeek && !account;

  return (
    <Stack gap={0}>
      <PageHeader title="Marketing" action={!empty && upload}>
        Is the marketing team gaining us worth? The latest week at a glance.
      </PageHeader>
      {summary.isPending && <Loader size="sm" />}
      {summary.error && (
        <Alert color="red" role="alert" mb="md">
          {messageFor(summary.error.code, summary.error.message)}
        </Alert>
      )}
      {empty && <EmptyState title="No weeks uploaded yet" body={ROUTINE} action={upload} />}
      {data && !empty && (
        <>
          <Group mb="md" align="flex-end">
            <NativeSelect
              label="Account"
              value={account}
              onChange={(e) => {
                const value = e.currentTarget.value;
                setParams(value ? { account: value } : {}, { replace: true });
              }}
              data={[{ value: '', label: 'All accounts' }, ...data.accounts.map((a) => ({ value: a.id, label: a.label }))]}
              style={{ minWidth: 220 }}
            />
          </Group>
          <Verdict verdict={data.verdict} latestWeek={data.latestWeek} scoring={data.scoring} />
          <Scorecard items={data.scorecard} />
          {data.worth.weeks.length > 0 && <WorthCheck worth={data.worth} />}
          {data.trend.length > 0 && <Trends trend={data.trend} coverage={account ? null : data.coverage} />}
        </>
      )}
    </Stack>
  );
}
