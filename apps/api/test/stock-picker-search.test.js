import { test, expect } from 'vitest';
import { useTestDb } from './helpers/db.js';
import { buildTestApp } from './helpers/app.js';
import { stockHelpers } from './helpers/stock.js';

useTestDb();
const app = buildTestApp();
const { world, item } = stockHelpers(app);

test('the materials picker finds items by colour and by brand, not only by name', async () => {
  const w = await world();
  await item(w.admin, { name: 'Armani', brand: 'Armani', colour: 'Navy' });
  await item(w.admin, { name: 'Armani', brand: 'Armani', colour: 'Ivory' });
  await item(w.admin, { name: 'Raw silk', brand: 'Mysore Silks', colour: 'Red' });

  const byColour = await w.ops.agent.get('/v1/stock/picker?q=navy');
  expect(byColour.body.items.map((i) => i.colour)).toEqual(['Navy']);
  const byBrand = await w.ops.agent.get('/v1/stock/picker?q=mysore');
  expect(byBrand.body.items.map((i) => i.name)).toEqual(['Raw silk']);
  const byName = await w.ops.agent.get('/v1/stock/picker?q=arm');
  expect(byName.body.items).toHaveLength(2);
});
