import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Anchor, Button, Group, Paper, Stack, Text } from '@mantine/core';
import { IconDownload, IconUpload } from '@tabler/icons-react';
import { PageHeader } from '../../components/PageHeader.jsx';
import { messageFor } from '../../lib/errorMessages.js';
import { StatusLabel } from './Scorecard.jsx';
import { MARKETING_MAX_BYTES, downloadMarketingTemplate, usePreviewWeek, useSaveWeek, weekLabel } from './marketingApi.js';

const hidden = { position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0 0 0 0)', border: 0 };
const ROW_STATUS = { ready: ['Ready', 'on_track'], replace: ['Will replace the stored numbers', 'slipping'], error: [null, 'off_track'] };

/** "Row 3 · Instagram · @vs_bridal · week of 23 Nov — Will replace the stored numbers" / "Row 4 — Total followers: …". */
export function rowText(row) {
  if (row.status === 'error') {
    return `Row ${row.rowNo} — ${row.errors.map((e) => (e.column ? `${e.column}: ${e.message}` : e.message)).join(' ')}`;
  }
  return `Row ${row.rowNo} · ${row.data.platform} · ${row.data.handle} · week of ${weekLabel(row.data.weekStart)} — ${ROW_STATUS[row.status][0]}`;
}

const countsText = ({ ready, replace, error }) => `${ready} ready · ${replace} will replace · ${error} ${error === 1 ? 'needs' : 'need'} fixing`;

function savedText({ ready, replace, error }) {
  const skipped = error ? ` ${error} ${error === 1 ? 'row needing fixing was' : 'rows needing fixing were'} left out.` : '';
  return `Saved: ${ready} new, ${replace} replaced.${skipped}`;
}

/** Uploading the week's sheet: template, choose the filled file, check each row, then save. */
export function UploadWeek() {
  const input = useRef(null);
  const preview = usePreviewWeek();
  const save = useSaveWeek();
  const [problem, setProblem] = useState(null);
  const [downloadError, setDownloadError] = useState(null);
  const checked = preview.data;
  const saveable = checked ? checked.counts.ready + checked.counts.replace : 0;

  function choose(event) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setProblem(null);
    save.reset();
    if (file.size > MARKETING_MAX_BYTES) return setProblem('This file is larger than 5 MB. Upload one week at a time.');
    if (!/\.(xlsx|csv)$/i.test(file.name)) return setProblem('Save the file as Excel Workbook (.xlsx) and upload again.');
    preview.mutate(file);
  }

  async function template() {
    setDownloadError(null);
    try {
      await downloadMarketingTemplate();
    } catch (error) {
      setDownloadError(messageFor(error.code, error.message));
    }
  }

  const error = problem ?? (preview.error && messageFor(preview.error.code, preview.error.message));

  return (
    <Stack gap="md">
      <PageHeader title="Upload a week">
        <Anchor component={Link} to="/marketing" size="sm">
          Back to Marketing
        </Anchor>
      </PageHeader>
      <Paper withBorder radius="md" p="md">
        <Text mb="sm">
          The marketing team fills one row per account for the week (Monday to Sunday). An account is a platform and handle, so the same handle on Instagram and Facebook is two rows. Uploading the same account and week again replaces its numbers, so a corrected sheet can simply be uploaded again.
        </Text>
        <Group gap="sm">
          <Button variant="outline" leftSection={<IconDownload size={18} aria-hidden />} onClick={template}>
            Download template
          </Button>
          <input ref={input} type="file" accept=".xlsx,.csv" aria-label="Weekly sheet file" tabIndex={-1} style={hidden} onChange={choose} />
          <Button leftSection={<IconUpload size={18} aria-hidden />} loading={preview.isPending} onClick={() => input.current?.click()}>
            Choose filled sheet
          </Button>
        </Group>
        {downloadError && (
          <Alert color="red" role="alert" mt="sm">
            {downloadError}
          </Alert>
        )}
        {error && (
          <Alert color="red" role="alert" mt="sm">
            {error}
          </Alert>
        )}
      </Paper>

      {checked && (
        <Paper withBorder radius="md" p="md">
          <h2 style={{ fontSize: 18, margin: 0 }}>{checked.fileName}</h2>
          <Text fw={600} className="vs-figures" mt={4} mb="sm">
            {countsText(checked.counts)}
          </Text>
          <Stack gap={4} component="ul" aria-label="Rows" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {checked.rows.map((row) => (
              <li key={row.rowNo} className="vs-panel" style={{ padding: '8px 12px', display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                <StatusLabel status={ROW_STATUS[row.status][1]} words="" />
                <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                  {rowText(row)}
                </Text>
              </li>
            ))}
          </Stack>
          {save.isSuccess ? (
            <Alert color="green" mt="md" role="status">
              <Text size="sm">{savedText(save.data.counts)}</Text>
              <Anchor component={Link} to="/marketing" size="sm">
                See Marketing
              </Anchor>
            </Alert>
          ) : (
            <Group mt="md" gap="sm" align="center">
              <Button disabled={!saveable} loading={save.isPending} onClick={() => save.mutate(checked)}>
                Save week
              </Button>
              {checked.counts.error > 0 && saveable > 0 && (
                <Text size="sm" c="var(--vs-muted)">
                  Rows needing fixing are left out; fix them in the sheet and upload it again.
                </Text>
              )}
              {!saveable && (
                <Text size="sm" c="var(--vs-muted)">
                  No rows can be saved. Fix the sheet and upload it again.
                </Text>
              )}
            </Group>
          )}
          {save.error && (
            <Alert color="red" role="alert" mt="sm">
              {messageFor(save.error.code, save.error.message)}
            </Alert>
          )}
        </Paper>
      )}
    </Stack>
  );
}
