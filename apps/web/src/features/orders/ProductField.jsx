import { useEffect, useRef } from 'react';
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

  // Pre-select the only product when the type's product list changes and nothing is chosen yet.
  // The latest value and callback are read from a ref, so re-renders cannot re-run this effect.
  const latest = useRef({ value, onChange });
  latest.current = { value, onChange };
  useEffect(() => {
    const now = latest.current;
    if (single && !now.value) now.onChange(single);
  }, [single]);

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
