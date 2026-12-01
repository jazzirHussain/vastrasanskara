import { useEffect, useRef, useState } from 'react';
import { Button, Group, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconFileDownload, IconPrinter, IconShare } from '@tabler/icons-react';
import { downloadFile } from '../../lib/download.js';
import { billErrorMessage } from '../../lib/errorMessages.js';
import { sharePdf } from '../../lib/share.js';
import { openInNewTab } from '../../lib/upload.js';
import { fetchPdfLink, quotationPdfUrl, usePdfLink } from './billingApi.js';

/** How long to keep checking for a PDF before saying it is taking longer than usual. */
export const PDF_PATIENCE_MS = 2 * 60_000;

const NOT_READY = 'The PDF is not ready yet. Try again in a minute.';
const SLOW = 'The PDF is taking longer than usual. Try again in a minute.';
const PRINT_FAILED = 'Couldn’t open the PDF. Check your connection and try again.';
const SHARE_FAILED = 'Couldn’t share. Use Print / PDF to download it instead.';

class PdfNotReady extends Error {}

const tell = (message) => notifications.show({ color: 'red', message });

/**
 * A small "PDF" button for a document in a list (`name` such as "receipt RCPT/2627/0004"): asks
 * for a fresh link only when tapped and opens the PDF, or says it is not ready yet. A tap does not
 * also open the row it sits in.
 */
export function PdfLinkButton({ docId, name }) {
  const [opening, setOpening] = useState(false);
  async function open(event) {
    event.stopPropagation();
    setOpening(true);
    try {
      await openInNewTab(async () => {
        const data = await fetchPdfLink(docId);
        if (data?.status !== 'ready' || !data.url) throw new PdfNotReady();
        return data.url;
      });
    } catch (e) {
      tell(e instanceof PdfNotReady ? NOT_READY : PRINT_FAILED);
    } finally {
      setOpening(false);
    }
  }
  return (
    <Button
      size="compact-sm"
      variant="subtle"
      leftSection={<IconFileDownload size={16} />}
      loading={opening}
      onClick={open}
      onKeyDown={(e) => e.stopPropagation()}
      aria-label={`PDF of ${name}`}
    >
      PDF
    </Button>
  );
}

/**
 * "Download quotation" for a draft: the PDF is made on request and saved straight away.
 * `onBeforeDownload` saves the page's changes first; when it answers false nothing is fetched,
 * so the PDF never shows figures other than the ones on screen.
 */
export function QuotationDownload({ invoiceId, onBeforeDownload }) {
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    try {
      if (onBeforeDownload && !(await onBeforeDownload())) {
        tell('Fix the highlighted details first');
        return;
      }
      await downloadFile(quotationPdfUrl(invoiceId), { fallbackName: 'quotation.pdf' });
    } catch (error) {
      notifications.show({ color: 'red', message: billErrorMessage(error) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <Button size="md" variant="default" leftSection={<IconFileDownload size={18} />} loading={busy} onClick={download} style={{ alignSelf: 'flex-start' }}>
      Download quotation
    </Button>
  );
}

/**
 * "Print / PDF" and "Share" for an issued document. The PDF is made a moment after issue:
 * until then the button says "Preparing the PDF…" and the link is re-checked every 5 seconds,
 * for two minutes at most; after that the person is told and can try again. Each tap asks for
 * a fresh signed link (they last 5 minutes).
 */
export function PdfButtons({ docId, number, kind = 'Bill' }) {
  const [slow, setSlow] = useState(false);
  const link = usePdfLink(docId, { poll: !slow });
  const [sharing, setSharing] = useState(false);
  const fetched = useRef(null); // a PDF fetched for a share the browser refused to start
  const pending = link.data?.status === 'pending';
  // A failed link request leaves the buttons usable: each tap asks again.
  const usable = link.data?.status === 'ready' || link.isError;

  useEffect(() => {
    if (!pending || slow) return undefined;
    const timer = setTimeout(() => setSlow(true), PDF_PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [pending, slow]);

  const freshLink = async () => {
    const { data, error } = await link.refetch();
    if (error) throw error;
    if (data?.status !== 'ready' || !data.url) throw new PdfNotReady();
    return data;
  };
  const print = () => openInNewTab(async () => (await freshLink()).url).catch((e) => tell(e instanceof PdfNotReady ? NOT_READY : PRINT_FAILED));

  async function share() {
    setSharing(true);
    try {
      const file = fetched.current;
      fetched.current = null;
      const data = file ? { filename: file.name } : await freshLink();
      const result = await sharePdf({ url: data.url, filename: data.filename, title: `${kind} ${number}`, file });
      if (result === 'downloaded') notifications.show({ color: 'neem', message: 'The PDF is saved in your downloads.' });
    } catch (error) {
      if (error?.name === 'NotAllowedError' && error.file) {
        fetched.current = error.file;
        notifications.show({ color: 'indigo', message: 'The PDF is ready. Tap Share again to send it.' });
      } else {
        tell(error instanceof PdfNotReady ? NOT_READY : SHARE_FAILED);
      }
    } finally {
      setSharing(false);
    }
  }

  function tryAgain() {
    setSlow(false);
    link.refetch();
  }

  return (
    <Stack gap="xs">
      <Group gap="sm" grow preventGrowOverflow={false} style={{ maxWidth: 420 }}>
        <Button size="md" leftSection={<IconPrinter size={18} />} disabled={!usable} onClick={print}>
          {usable ? 'Print / PDF' : 'Preparing the PDF…'}
        </Button>
        <Button size="md" variant="default" leftSection={<IconShare size={18} />} disabled={!usable} loading={sharing} onClick={share}>
          Share
        </Button>
      </Group>
      {slow && pending && (
        <Group gap="sm">
          <Text size="sm">{SLOW}</Text>
          <Button size="sm" variant="light" onClick={tryAgain}>
            Try again
          </Button>
        </Group>
      )}
    </Stack>
  );
}
