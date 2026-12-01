import { Alert, Button, Group, NumberInput, SimpleGrid, Stack, Text, TextInput, Title } from '@mantine/core';
import { financialYear } from '@vs/shared/fy.js';
import { fieldErrors } from '../../lib/fieldErrors.js';
import { useBranch, useSaveBranch } from './settingsApi.js';

const DOC_TYPES = [
  ['invoice', 'Invoice'],
  ['credit_note', 'Credit note'],
  ['receipt_voucher', 'Receipt voucher'],
  ['receipt', 'Receipt'],
  ['refund', 'Refund'],
  ['expense', 'Expense'],
  ['order', 'Order'],
];

/** First number of each document series for the current financial year (e.g. continuing from paper). */
export function NumberingTab({ values, set, errors, branchDraft, setBranchDraft }) {
  const saveBranch = useSaveBranch();
  const savedBranch = useBranch();
  const branchErrors = fieldErrors(saveBranch.error);
  const fy = financialYear(new Date());
  const series = values.numberSeries;

  function setStart(docType, value) {
    const key = `${docType}:${fy.code}`;
    const next = { ...series };
    if (value === '') delete next[key];
    else next[key] = value;
    set('numberSeries', next);
  }

  return (
    <Stack>
      <Text size="sm" c="dimmed">
        Financial year {fy.label}. Leave empty to start at 1. Only takes effect before the first
        document of the year is issued.
      </Text>
      <SimpleGrid cols={{ base: 1, sm: 2 }}>
        {DOC_TYPES.map(([docType, label]) => {
          const key = `${docType}:${fy.code}`;
          return (
            <NumberInput
              key={docType}
              label={`${label} — first number`}
              min={1}
              allowDecimal={false}
              value={series[key] ?? ''}
              onChange={(v) => setStart(docType, v)}
              error={errors[`numberSeries.${key}`]}
            />
          );
        })}
      </SimpleGrid>

      {branchDraft && (
        <>
          <Title order={4}>Quotation numbers</Title>
          {saveBranch.error && <Alert color="red">{saveBranch.error.message}</Alert>}
          {saveBranch.isSuccess && <Alert color="green">Quotation prefix saved.</Alert>}
          <TextInput
            label="Quotation prefix"
            description="Up to 6 letters, digits, / or -"
            value={branchDraft.prefixes.quotation}
            onChange={(e) => {
              const quotation = e.currentTarget.value.toUpperCase();
              setBranchDraft((d) => ({ ...d, prefixes: { ...d.prefixes, quotation } }));
            }}
            error={branchErrors['prefixes.quotation']}
          />
          <Group>
            <Button
              variant="light"
              loading={saveBranch.isPending}
              onClick={() => {
                // Only the prefixes, from the last saved branch: unsaved Business-tab edits stay unsaved.
                const prefixes = { ...savedBranch.data?.prefixes, quotation: branchDraft.prefixes.quotation };
                saveBranch.mutate({ prefixes });
              }}
            >
              Save quotation prefix
            </Button>
          </Group>
        </>
      )}
    </Stack>
  );
}
