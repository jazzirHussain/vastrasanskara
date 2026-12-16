import { test, expect } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server, asOperations } from '../../test/server.js';
import { renderApp } from '../../test/setup.js';
import { orderDetailFixture } from '../../test/orders.js';
import { orderBody } from './NewOrderPage.jsx';

const PRODUCTS = [
  { id: 'p1', name: 'Padded Blouse', unit: 'PCS' },
  { id: 'p2', name: 'Corset Blouse', unit: 'PCS' },
];

test('the garment editor saves the product chosen for the garment type', async () => {
  asOperations();
  const order = orderDetailFixture();
  let sent;
  server.use(
    http.get('/v1/orders/o1', () => HttpResponse.json(order)),
    http.get('/v1/catalog/products-for-type', () => HttpResponse.json({ products: PRODUCTS })),
    http.patch('/v1/garments/g1', async ({ request }) => {
      sent = await request.json();
      return HttpResponse.json(order.garments[0]);
    }),
  );
  renderApp('/orders/o1');
  await userEvent.click(await screen.findByRole('button', { name: 'Edit garment' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(within(dialog).getByLabelText('Product'));
  await userEvent.click(await screen.findByRole('option', { name: 'Corset Blouse' }));
  await userEvent.click(within(dialog).getByRole('button', { name: 'Save garment' }));
  await expect.poll(() => sent).toEqual({ version: 0, catalogItemId: 'p2' });
});

test('a new order keeps its single product when the garment type is picked again', async () => {
  asOperations();
  sessionStorage.setItem('vs-new-order', JSON.stringify({
    step: 1,
    customer: { id: 'c1', name: 'Asha' },
    designerId: null,
    priority: 'normal',
    pickupDate: '',
    occasionDate: '',
    notes: '',
    garments: [{ uid: 'u1', type: 'blouse', catalogItemId: null, description: '', fabric: '', designNotes: '', price: '', quantity: 1, dueDate: '', referenceKeys: [], materials: [] }],
  }));
  server.use(http.get('/v1/catalog/products-for-type', () => HttpResponse.json({ products: [PRODUCTS[0]] })));
  renderApp('/orders/new');
  await userEvent.selectOptions(await screen.findByLabelText('Garment type'), 'blouse');
  expect(await screen.findByLabelText('Description')).toBeInTheDocument();
  expect(screen.getByPlaceholderText('Choose the product')).toHaveValue('Padded Blouse');
});

test('the order sends each garment\'s product, or null when none is chosen', () => {
  const draft = {
    customer: { id: 'c1' },
    designerId: 'd1',
    priority: 'normal',
    expectedBudget: '',
    pickupDate: '2027-01-29',
    occasionDate: '',
    notes: '',
    enquiryId: null,
    garments: [
      { type: 'blouse', catalogItemId: 'p2', description: 'Boat neck', fabric: '', designNotes: '', price: 4500, quantity: 1, dueDate: '', referenceKeys: [], materials: [] },
      { type: 'blouse', catalogItemId: null, description: 'Plain', fabric: '', designNotes: '', price: 3000, quantity: 1, dueDate: '', referenceKeys: [], materials: [] },
    ],
  };
  const body = orderBody(draft, {});
  expect(body.garments.map((g) => g.catalogItemId)).toEqual(['p2', null]);
});
