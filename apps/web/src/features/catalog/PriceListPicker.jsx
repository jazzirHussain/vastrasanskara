import { useState } from 'react';
import { Select } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useCatalogPage } from './catalogApi.js';

/**
 * A search over the active price list: the first 25 items at first, then the items the typed text
 * matches (name or HSN/SAC), searched on the server. `selected` (the chosen item) stays listed and
 * labelled even when the search leaves it out. `onPick(item)` gets the whole item.
 */
export function PriceListPicker({ value, selected, onPick, nothingFoundMessage = 'Nothing on the price list matches', ...props }) {
  const [search, setSearch] = useState('');
  const [q] = useDebouncedValue(search.trim(), 250);
  const list = useCatalogPage({ active: true, q });
  const found = list.data?.pages[0]?.items ?? [];
  const options = selected && !found.some((i) => i.id === selected.id) ? [selected, ...found] : found;
  const labelOf = (i) => (i.active ? i.name : `${i.name} (no longer on the price list)`);
  return (
    <Select
      searchable
      allowDeselect={false}
      {...props}
      value={value}
      searchValue={search}
      // The chosen item's own name is what the box shows after a pick; it is not a new search.
      onSearchChange={(text) => setSearch(selected && text === selected.name ? '' : text)}
      filter={({ options: all }) => all}
      data={options.map((i) => ({ value: i.id, label: labelOf(i) }))}
      nothingFoundMessage={nothingFoundMessage}
      onChange={(id) => {
        const item = options.find((i) => i.id === id);
        if (item) onPick(item);
      }}
    />
  );
}
