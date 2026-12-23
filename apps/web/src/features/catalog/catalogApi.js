import { useInfiniteQuery, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api.js';

/** The branch's price-list items; `active` (true/false) and `kind` narrow the list. */
export function useCatalogItems({ active, kind } = {}) {
  return useQuery({
    queryKey: ['catalog', { active, kind }],
    queryFn: () => apiFetch('/v1/catalog/items', { query: { active, kind } }),
    staleTime: 60_000,
  });
}

/** The price list a page at a time, searched (name or HSN/SAC) and filtered on the server. */
export function useCatalogPage({ active, kind, q } = {}) {
  return useInfiniteQuery({
    queryKey: ['catalog', 'page', { active, kind: kind ?? '', q: q ?? '' }],
    queryFn: ({ pageParam }) =>
      apiFetch('/v1/catalog/items/page', { query: { active, kind: kind || undefined, q: q || undefined, cursor: pageParam } }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 60_000,
  });
}

/** The items on a bill or quotation by id, as a Map (items still loading are not in it yet). */
export function useCatalogItemsById(ids) {
  const results = useQueries({
    queries: [...new Set(ids)].map((id) => ({
      queryKey: ['catalog', 'item', id],
      queryFn: () => apiFetch(`/v1/catalog/items/${id}`),
      staleTime: 60_000,
    })),
  });
  return new Map(results.filter((r) => r.data).map((r) => [r.data.id, r.data]));
}

/** Creates (no `id`) or updates (`id` + `body` with `version`) an item; every list refreshes. */
export function useSaveItem() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['catalog'] });
  const mutation = useMutation({
    mutationFn: ({ id, body }) =>
      apiFetch(id ? `/v1/catalog/items/${id}` : '/v1/catalog/items', { method: id ? 'PATCH' : 'POST', body }),
    onSuccess: refresh,
  });
  return { ...mutation, refresh };
}

/** The active products a garment of this type can be billed as (names and units only). */
export function useProductsForType(type) {
  return useQuery({
    queryKey: ['products-for-type', type],
    queryFn: () => apiFetch('/v1/catalog/products-for-type', { query: { type } }),
    enabled: Boolean(type),
    staleTime: 60_000,
  });
}
