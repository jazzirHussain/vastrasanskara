import { test, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server, asAdmin, defaultSettings, defaultBranch } from '../../test/server.js';
import { renderApp } from '../../test/setup.js';
test('saves bill due days and shows field errors', async () => {
  asAdmin(); let sent;
  server.use(http.get('/v1/settings', () => HttpResponse.json(defaultSettings)),
             http.put('/v1/settings', async ({ request }) => { sent = await request.json();
               return HttpResponse.json({ error: { code: 'VALIDATION_FAILED', details: [{ path: 'billDueDays', message: 'Too big' }] } }, { status: 400 }); }));
  renderApp('/settings');
  await userEvent.click(await screen.findByRole('tab', { name: 'Money' }));
  const input = screen.getByLabelText('Bill due days');
  await userEvent.clear(input); await userEvent.type(input, '400');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(sent.billDueDays).toBe(400);
  expect(await screen.findByText('Too big')).toBeInTheDocument();
});

const withBranch = () => server.use(
  http.get('/v1/settings', () => HttpResponse.json(defaultSettings)),
  http.get('/v1/branch', () => HttpResponse.json(defaultBranch)),
);

test('money: B2CL threshold is entered in rupees and saved in paise', async () => {
  asAdmin(); withBranch(); let sent;
  server.use(http.put('/v1/settings', async ({ request }) => { sent = await request.json(); return HttpResponse.json(sent); }));
  renderApp('/settings');
  await userEvent.click(await screen.findByRole('tab', { name: 'Money' }));
  const input = screen.getByLabelText('B2CL threshold (₹)');
  expect(input).toHaveValue('1,00,000');
  await userEvent.clear(input); await userEvent.type(input, '250000');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await expect.poll(() => sent?.b2clThreshold).toBe(25000000);
  expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
});
test('production: default days per stage use the stage names', async () => {
  asAdmin(); withBranch(); let sent;
  server.use(http.put('/v1/settings', async ({ request }) => { sent = await request.json(); return HttpResponse.json(sent); }));
  renderApp('/settings');
  await userEvent.click(await screen.findByRole('tab', { name: 'Production' }));
  const handwork = screen.getByLabelText('Handwork (days)');
  await userEvent.clear(handwork); await userEvent.type(handwork, '9');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await expect.poll(() => sent?.stageDurations.default.handwork).toBe(9);
});
test('business: branch details save to /v1/branch', async () => {
  asAdmin(); withBranch(); let sent;
  server.use(http.put('/v1/branch', async ({ request }) => { sent = await request.json(); return HttpResponse.json({ ...defaultBranch, ...sent }); }));
  renderApp('/settings');
  const legal = await screen.findByLabelText('Legal name');
  expect(legal).toHaveValue('Vastrasanskara Pvt Ltd');
  await userEvent.type(screen.getByLabelText('GSTIN'), '29ABCDE1234F1Z5');
  await userEvent.click(screen.getByRole('button', { name: 'Save business details' }));
  await expect.poll(() => sent?.gstin).toBe('29ABCDE1234F1Z5');
  expect(sent.prefixes.invoice).toBe('INV');
});
test('saves only changed settings', async () => {
  asAdmin(); withBranch(); const bodies = [];
  server.use(http.put('/v1/settings', async ({ request }) => { const body = await request.json(); bodies.push(body); return HttpResponse.json({ ...defaultSettings, ...body }); }));
  renderApp('/settings');
  await userEvent.click(await screen.findByRole('tab', { name: 'Money' }));
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('No changes to save.')).toBeInTheDocument();
  expect(bodies).toHaveLength(0);
  const input = screen.getByLabelText('Bill due days');
  await userEvent.clear(input); await userEvent.type(input, '5');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies[0]).toEqual({ billDueDays: 5 });
  expect(await screen.findByText('Settings saved.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('No changes to save.')).toBeInTheDocument();
  expect(bodies).toHaveLength(1);
});
test('the appointments tab sets the opening time', async () => {
  asAdmin(); withBranch(); let sent;
  server.use(http.put('/v1/settings', async ({ request }) => { sent = await request.json(); return HttpResponse.json({ ...defaultSettings, ...sent }); }));
  renderApp('/settings');
  await userEvent.click(await screen.findByRole('tab', { name: 'Appointments' }));
  const input = screen.getByLabelText('Appointments start at');
  expect(input).toHaveValue('10:00');
  expect(screen.getByText('Free times are offered from here until closing time.')).toBeInTheDocument();
  await userEvent.clear(input); await userEvent.type(input, '09:30');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await expect.poll(() => sent?.openingTime).toBe('09:30');
});
test('business: PAN, bank details and terms save to /v1/branch', async () => {
  asAdmin(); withBranch(); let sent;
  server.use(http.put('/v1/branch', async ({ request }) => { sent = await request.json(); return HttpResponse.json({ ...defaultBranch, ...sent }); }));
  renderApp('/settings');
  await userEvent.type(await screen.findByLabelText('PAN'), 'bybpr1438k');
  await userEvent.type(screen.getByLabelText('Account name'), 'Vastra Sanskara');
  await userEvent.type(screen.getByLabelText('Account number'), '123456789012');
  await userEvent.type(screen.getByLabelText('IFSC'), 'hdfc0001234');
  await userEvent.type(screen.getByLabelText('Bank name'), 'HDFC Bank');
  const terms = screen.getByLabelText('Terms & conditions');
  expect(terms).toHaveValue('1. Goods once sold will not be taken back or exchanged\n2. All disputes are subject to Karnataka jurisdiction only');
  await userEvent.clear(terms); await userEvent.type(terms, 'Pay on time');
  await userEvent.click(screen.getByRole('button', { name: 'Save business details' }));
  await expect.poll(() => sent?.pan).toBe('BYBPR1438K');
  expect(sent.bank).toEqual({ accountName: 'Vastra Sanskara', accountNumber: '123456789012', ifsc: 'HDFC0001234', bankName: 'HDFC Bank' });
  expect(sent.invoiceTerms).toBe('Pay on time');
  expect(sent.prefixes.quotation).toBe('V/QO');
});
test('business: an invalid IFSC shows the API field error', async () => {
  asAdmin(); withBranch();
  server.use(http.put('/v1/branch', () => HttpResponse.json({ error: { code: 'VALIDATION_FAILED', details: [{ path: 'bank.ifsc', message: 'Invalid IFSC' }] } }, { status: 400 })));
  renderApp('/settings');
  await userEvent.type(await screen.findByLabelText('IFSC'), 'bad');
  await userEvent.click(screen.getByRole('button', { name: 'Save business details' }));
  expect(await screen.findByText('Invalid IFSC')).toBeInTheDocument();
});
test('business: a saved signature key is sent back and an old branch gets a bank object and default terms', async () => {
  asAdmin();
  server.use(http.get('/v1/settings', () => HttpResponse.json(defaultSettings)),
             http.get('/v1/branch', () => HttpResponse.json({ ...defaultBranch, signatureKey: 'sig/1.png', bank: null, invoiceTerms: null })));
  let sent;
  server.use(http.put('/v1/branch', async ({ request }) => { sent = await request.json(); return HttpResponse.json({ ...defaultBranch, ...sent }); }));
  renderApp('/settings');
  expect(await screen.findByLabelText('Account name')).toHaveValue('');
  expect(screen.getByLabelText('Upload signature')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Save business details' }));
  await expect.poll(() => sent?.signatureKey).toBe('sig/1.png');
  expect(sent.bank).toEqual({ accountName: '', accountNumber: '', ifsc: '', bankName: '' });
  expect(sent.invoiceTerms).toBe('1. Goods once sold will not be taken back or exchanged\n2. All disputes are subject to Karnataka jurisdiction only');
});
test('numbering: the quotation prefix saves under prefixes.quotation', async () => {
  asAdmin(); withBranch(); let sent;
  server.use(http.put('/v1/branch', async ({ request }) => { sent = await request.json(); return HttpResponse.json({ ...defaultBranch, ...sent }); }));
  renderApp('/settings');
  await userEvent.click(await screen.findByRole('tab', { name: 'Numbering' }));
  const input = screen.getByLabelText('Quotation prefix');
  expect(input).toHaveValue('V/QO');
  await userEvent.clear(input); await userEvent.type(input, 'QT');
  await userEvent.click(screen.getByRole('button', { name: 'Save quotation prefix' }));
  await expect.poll(() => sent?.prefixes.quotation).toBe('QT');
});
test('money: quotation validity days save to settings', async () => {
  asAdmin(); withBranch(); let sent;
  server.use(http.put('/v1/settings', async ({ request }) => { sent = await request.json(); return HttpResponse.json({ ...defaultSettings, ...sent }); }));
  renderApp('/settings');
  await userEvent.click(await screen.findByRole('tab', { name: 'Money' }));
  const input = screen.getByLabelText('Quotation valid for (days)');
  expect(input).toHaveValue('7');
  await userEvent.clear(input); await userEvent.type(input, '14');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await expect.poll(() => sent?.quotationValidityDays).toBe(14);
});
test('numbering: saving the quotation prefix sends only the prefixes, not unsaved business edits', async () => {
  asAdmin(); withBranch(); let sent;
  server.use(http.put('/v1/branch', async ({ request }) => { sent = await request.json(); return HttpResponse.json({ ...defaultBranch, ...sent }); }));
  renderApp('/settings');
  const name = await screen.findByLabelText('Business name');
  await userEvent.clear(name); await userEvent.type(name, 'Changed name');
  await userEvent.click(screen.getByRole('tab', { name: 'Numbering' }));
  const input = await screen.findByLabelText('Quotation prefix');
  await userEvent.clear(input); await userEvent.type(input, 'QT');
  await userEvent.click(screen.getByRole('button', { name: 'Save quotation prefix' }));
  await expect.poll(() => sent).toBeTruthy();
  expect(sent).toEqual({ prefixes: { ...defaultBranch.prefixes, quotation: 'QT' } });
});
test('business: the signature picker offers only PNG and JPEG, as the server accepts', async () => {
  asAdmin();
  server.use(http.get('/v1/settings', () => HttpResponse.json(defaultSettings)), http.get('/v1/branch', () => HttpResponse.json(defaultBranch)));
  renderApp('/settings');
  await screen.findByLabelText('Upload signature');
  const accepts = [...document.querySelectorAll('input[type="file"]')].map((i) => i.getAttribute('accept'));
  expect(accepts).toEqual(['image/png,image/jpeg,image/webp', 'image/png,image/jpeg']);
});

test('marketing: weekly goals save as marketingTargets, blank meaning no goal', async () => {
  asAdmin(); withBranch(); let sent;
  server.use(
    http.get('/v1/settings', () => HttpResponse.json({ ...defaultSettings, marketingTargets: { posts: 4, reels: null, followersGained: null, viewsPerReel: null, leads: null } })),
    http.put('/v1/settings', async ({ request }) => { sent = await request.json(); return HttpResponse.json({ ...defaultSettings, ...sent }); }),
  );
  renderApp('/settings');
  await userEvent.click(await screen.findByRole('tab', { name: 'Marketing' }));
  expect(screen.getByLabelText('Posts per week')).toHaveValue('4');
  expect(screen.getByText(/a number with a goal waits until every account has sent its numbers/)).toBeInTheDocument();
  await userEvent.clear(screen.getByLabelText('Posts per week'));
  await userEvent.type(screen.getByLabelText('Leads per week'), '6');
  await userEvent.type(screen.getByLabelText('Views per reel'), '1500');
  await userEvent.click(screen.getByRole('button', { name: 'Save' }));
  await expect.poll(() => sent?.marketingTargets).toEqual({ posts: null, reels: null, followersGained: null, viewsPerReel: 1500, leads: 6 });
});
