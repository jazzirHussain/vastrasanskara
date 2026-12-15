import { useEffect } from 'react';
import { Select, Text } from '@mantine/core';
import { useProductsForType } from '../catalog/catalogApi.js';

/**
 * The product a garment is billed as: only products linked to its type. Nothing is chosen for
 * the user when there are several; a type with exactly one product is pre-selected.
 */
export function ProductField({ type, value, onChange, error }) {
  const { data, isPending } = useProductsForType(type);
  const products = data?.products ?? [];
  const single = products.length === 1 ? products[0].id : null;

  useEffect(() => {
    if (single && !value) onChange(single);
  }, [single, value, onChange]);

  if (isPending) return null;
  if (!products.length) {
    return <Text size="sm" c="dimmed">No products for this garment type yet. Add one in the price list.</Text>;
  }
  return (
    <Select
      label="Product"
      placeholder="Choose the product"
      data={products.map((p) => ({ value: p.id, label: p.name }))}
      value={value ?? null}
      onChange={(next) => onChange(next)}
      clearable
      error={error}
    />
  );
}
