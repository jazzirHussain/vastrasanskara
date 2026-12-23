import { test, expect } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server, asAdmin, asDesigner, asOperations } from '../../test/server.js';
import { renderApp } from '../../test/setup.js';
import { asOwner, materialsAre, pickerRow } from '../../test/stock.js';

const clothing = [
  { upToUnitPrice: 250000, rateBp: 500 },
  { upToUnitPrice: null, rateBp: 1800 },
];
const blouse = {
  id: 'i1',
  name: 'Blouse stitching',
  kind: 'stitching_service',
  supplyType: 'service',
  hsnSac: '998822',
  unit: 'PCS',
  defaultPrice: 120000,
  gstSlabs: clothing,
  garmentTypes: ['blouse'],
  chargeFor: null,
  active: true,
  version: 3,
};

function items(list = []) {
  server.use(http.get('/v1/catalog/items', () => HttpResponse.json({ items: list })));
  server.use(http.get('/v1/catalog/items/page', () => HttpResponse.json({ items: list, nextCursor: null })));
}

// A stand-in for the server's price-list page: filters by kind and name / HSN/SAC, records each request.
function serverPage(list, seen = []) {
  server.use(
    http.get('/v1/catalog/items/page', ({ request }) => {
      const url = new URL(request.url);
      seen.push(Object.fromEntries(url.searchParams));
      const q = (url.searchParams.get('q') ?? '').toLowerCase();
      const kind = url.searchParams.get('kind');
      const found = list.filter(
        (i) => (!kind || i.kind === kind) && (!q || i.name.toLowerCase().includes(q) || i.hsnSac.includes(q)),
      );
      return HttpResponse.json({ items: found, nextCursor: null });
    }),
  );
  return seen;
}

test('adds a clothing item with the clothing preset', async () => {
  asAdmin();
  items();
  let body;
  server.use(
    http.post('/v1/catalog/items', async ({ request }) => {
      body = await request.json();
      return HttpResponse.json({ ...blouse, ...body, id: 'new', version: 0 }, { status: 201 });
    }),
  );
  renderApp('/catalog');
  expect(await screen.findByText('No items yet. Add what you sell so bills fill in by themselves.')).toBeInTheDocument();
  expect(screen.getByText('Ask your accountant to confirm HSN/SAC codes and GST rates.')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Add item' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText('Name'), 'Bridal lehenga');
  await userEvent.type(within(dialog).getByLabelText('HSN/SAC code'), '6204');
  await userEvent.type(within(dialog).getByLabelText('Default price (₹)'), '45000');
  expect(within(dialog).getByText('Clothing (5% up to ₹2,500 a piece, 18% above)')).toBeInTheDocument();
  await userEvent.click(within(dialog).getByRole('button', { name: 'Save item' }));
  await expect
    .poll(() => body)
    .toEqual({
      name: 'Bridal lehenga',
      kind: 'garment',
      supplyType: 'goods',
      hsnSac: '6204',
      unit: 'PCS',
      defaultPrice: 4500000,
      gstSlabs: clothing,
      garmentTypes: [],
      chargeFor: null,
      active: true,
    });
});

test('a service needs a SAC starting 99', async () => {
  asAdmin();
  items();
  let posted = false;
  server.use(
    http.post('/v1/catalog/items', () => {
      posted = true;
      return HttpResponse.json(blouse, { status: 201 });
    }),
  );
  renderApp('/catalog');
  await userEvent.click(await screen.findByRole('button', { name: 'Add item' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText('Name'), 'Alteration');
  await userEvent.click(within(dialog).getByRole('radio', { name: 'Stitching' }));
  expect(within(dialog).getByRole('radio', { name: 'Service' })).toBeChecked();
  await userEvent.type(within(dialog).getByLabelText('HSN/SAC code'), '6204');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Save item' }));
  expect(await within(dialog).findByText('SAC codes start with 99; goods use HSN codes')).toBeInTheDocument();
  expect(posted).toBe(false);
});

test('edits only what changed', async () => {
  asAdmin();
  items([blouse]);
  let patch;
  server.use(
    http.patch('/v1/catalog/items/:id', async ({ request }) => {
      patch = await request.json();
      return HttpResponse.json({ ...blouse, ...patch, version: 4 });
    }),
  );
  renderApp('/catalog');
  const row = (await screen.findByText('Blouse stitching')).closest('tr');
  expect(within(row).getByText('5% up to ₹2,500, then 18%')).toBeInTheDocument();
  expect(within(row).getByText('Service')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Edit Blouse stitching' }));
  const dialog = await screen.findByRole('dialog');
  const price = within(dialog).getByLabelText('Default price (₹)');
  await userEvent.clear(price);
  await userEvent.type(price, '1500');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Save item' }));
  await expect.poll(() => patch).toEqual({ version: 3, defaultPrice: 150000 });
});

test('a garment type already mapped explains which item has it', async () => {
  asAdmin();
  items([blouse]);
  server.use(
    http.post('/v1/catalog/items', () =>
      HttpResponse.json(
        {
          error: {
            code: 'CATALOG_MAPPING_TAKEN',
            message: 'Another item already bills this',
            details: { itemId: 'i1', name: 'Blouse stitching' },
          },
        },
        { status: 422 },
      ),
    ),
  );
  renderApp('/catalog');
  await userEvent.click(await screen.findByRole('button', { name: 'Add item' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText('Name'), 'Fancy blouse');
  await userEvent.type(within(dialog).getByLabelText('HSN/SAC code'), '6206');
  await userEvent.click(within(dialog).getByLabelText('Bill these garment types with this item'));
  await userEvent.click(await screen.findByRole('option', { name: 'Blouse' }));
  await userEvent.click(within(dialog).getByRole('button', { name: 'Save item' }));
  expect(await within(dialog).findByText('Blouse stitching already bills Blouse. Change that item first.')).toBeInTheDocument();
});

test('the search goes to the server by name or HSN/SAC', async () => {
  asAdmin();
  const saree = { ...blouse, id: 'i2', name: 'Saree fall', hsnSac: '5007', garmentTypes: [] };
  const seen = serverPage([blouse, saree]);
  renderApp('/catalog');
  const search = await screen.findByRole('searchbox', { name: 'Search price list' });
  expect(await screen.findByText('Saree fall')).toBeInTheDocument();
  await userEvent.type(search, 'blouse');
  expect(await screen.findByText('Blouse stitching')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByText('Saree fall')).toBeNull());
  expect(seen.at(-1)).toMatchObject({ q: 'blouse' });
  await userEvent.clear(search);
  await userEvent.type(search, '5007');
  expect(await screen.findByText('Saree fall')).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByText('Blouse stitching')).toBeNull());
  await userEvent.type(search, 'zzz');
  expect(await screen.findByText('Nothing matches')).toBeInTheDocument();
});

test('the kind filter goes to the server', async () => {
  asAdmin();
  const saree = { ...blouse, id: 'i2', name: 'Saree fall', hsnSac: '5007', kind: 'garment', garmentTypes: [] };
  const seen = serverPage([blouse, saree]);
  renderApp('/catalog');
  expect(await screen.findByText('Saree fall')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('textbox', { name: 'Kind' }));
  await userEvent.click(await screen.findByRole('option', { name: 'Garment' }));
  await waitFor(() => expect(screen.queryByText('Blouse stitching')).toBeNull());
  expect(screen.getByText('Saree fall')).toBeInTheDocument();
  expect(seen.at(-1)).toMatchObject({ kind: 'garment' });
});

test('more items load a page at a time', async () => {
  asAdmin();
  const seen = [];
  server.use(
    http.get('/v1/catalog/items/page', ({ request }) => {
      const cursor = new URL(request.url).searchParams.get('cursor');
      seen.push(cursor);
      return HttpResponse.json(
        cursor ? { items: [{ ...blouse, id: 'i3', name: 'Lehenga lining' }], nextCursor: null } : { items: [blouse], nextCursor: 'next' },
      );
    }),
  );
  renderApp('/catalog');
  expect(await screen.findByText('Blouse stitching')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
  expect(await screen.findByText('Lehenga lining')).toBeInTheDocument();
  expect(seen).toEqual([null, 'next']);
  expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
});

test('operations and designers do not see Price list', async () => {
  asOperations();
  const first = renderApp('/');
  expect(await screen.findByRole('link', { name: 'Orders' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Price list' })).toBeNull();
  first.unmount();
  asDesigner();
  renderApp('/');
  expect(await screen.findByRole('link', { name: 'Orders' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Price list' })).toBeNull();
});

test("editing an item's kind keeps its GST", async () => {
  asAdmin();
  const flat = { ...blouse, kind: 'garment', supplyType: 'goods', hsnSac: '6204', gstSlabs: [{ upToUnitPrice: null, rateBp: 1800 }], garmentTypes: [] };
  items([flat]);
  let patch;
  server.use(
    http.patch('/v1/catalog/items/:id', async ({ request }) => {
      patch = await request.json();
      return HttpResponse.json({ ...flat, ...patch, version: 4 });
    }),
  );
  renderApp('/catalog');
  await userEvent.click(await screen.findByRole('button', { name: 'Edit Blouse stitching' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(within(dialog).getByRole('radio', { name: 'Stitching' }));
  await userEvent.click(within(dialog).getByRole('button', { name: 'Save item' }));
  await expect.poll(() => patch).toEqual({ version: 3, kind: 'stitching_service' });
});

test('typing a decimal slab limit keeps what was typed', async () => {
  asAdmin();
  items([blouse]);
  let patch;
  server.use(
    http.patch('/v1/catalog/items/:id', async ({ request }) => {
      patch = await request.json();
      return HttpResponse.json({ ...blouse, ...patch, version: 4 });
    }),
  );
  renderApp('/catalog');
  await userEvent.click(await screen.findByRole('button', { name: 'Edit Blouse stitching' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Edit slabs' }));
  const limit = within(dialog).getByLabelText('Up to (₹ a piece)');
  await userEvent.clear(limit);
  await userEvent.type(limit, '12.5');
  expect(limit).toHaveValue('12.5');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Save item' }));
  await expect.poll(() => patch).toEqual({
    version: 3,
    gstSlabs: [{ upToUnitPrice: 1250, rateBp: 500 }, { upToUnitPrice: null, rateBp: 1800 }],
  });
});

test('a conflict offers reload', async () => {
  asAdmin();
  items([blouse]);
  server.use(http.patch('/v1/catalog/items/:id', () => HttpResponse.json({ error: { code: 'CONFLICT' } }, { status: 409 })));
  renderApp('/catalog');
  await userEvent.click(await screen.findByRole('button', { name: 'Edit Blouse stitching' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText('Name'), ' two');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Save item' }));
  expect(await within(dialog).findByText('Someone else changed this. Reload and try again.')).toBeInTheDocument();
  await userEvent.click(within(dialog).getByRole('button', { name: 'Reload' }));
  await expect.poll(() => screen.queryByRole('dialog')).toBeNull();
});

test('a material item can be taken from stock', async () => {
  asOwner();
  items();
  const silkId = '64b7f0c2a1b2c3d4e5f60718';
  materialsAre({ picker: [pickerRow({ id: silkId })] });
  let body;
  server.use(
    http.post('/v1/catalog/items', async ({ request }) => {
      body = await request.json();
      return HttpResponse.json({ ...blouse, ...body, id: 'new', version: 0 }, { status: 201 });
    }),
  );
  renderApp('/catalog');
  await userEvent.click(await screen.findByRole('button', { name: 'Add item' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText('Name'), 'Silk by the metre');
  await userEvent.click(within(dialog).getByText('Material'));
  await userEvent.type(within(dialog).getByLabelText('HSN/SAC code'), '5007');
  await userEvent.type(within(dialog).getByLabelText('Default price (₹)'), '1500');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Take from stock (optional)' }));
  await userEvent.click(await within(dialog).findByRole('button', { name: 'Red silk · Raw silk · Red — 8.5 m free' }));
  expect(within(dialog).getByText('Taken from stock: Red silk')).toBeInTheDocument();
  await userEvent.click(within(dialog).getByRole('button', { name: 'Save item' }));
  await expect.poll(() => body?.stockItemId).toBe(silkId);
  expect(body.kind).toBe('material');
});
