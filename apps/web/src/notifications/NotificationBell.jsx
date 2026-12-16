import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ActionIcon, Button, Group, Indicator, Loader, Popover, ScrollArea, Stack, Tabs, Text, UnstyledButton } from '@mantine/core';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '../lib/api.js';

const NOTIFICATIONS_KEY = ['notifications'];
const COUNT_POLL_MS = 60_000;
const PAGE_SIZE = 15;

function unreadLabel(count) {
  if (count === 0) return 'No unread notifications';
  return `${count} unread notification${count === 1 ? '' : 's'}`;
}

function BellIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

/** The unread count only: one small request a minute, so the bell stays current without loading lists. */
function useUnreadCount() {
  return useQuery({
    queryKey: [...NOTIFICATIONS_KEY, 'count'],
    queryFn: () => apiFetch('/v1/notifications', { query: { status: 'unread', limit: 1 } }),
    select: (data) => data.unreadCount,
    refetchInterval: COUNT_POLL_MS,
  });
}

/** One status's notifications, a page at a time. Fetched only while the popover is open on that tab. */
function useNotificationPages(status, enabled) {
  return useInfiniteQuery({
    queryKey: [...NOTIFICATIONS_KEY, 'list', status],
    queryFn: ({ pageParam }) =>
      apiFetch('/v1/notifications', { query: { status, limit: PAGE_SIZE, cursor: pageParam } }),
    initialPageParam: undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
  });
}

function NotificationList({ status, open, onOpenItem }) {
  const query = useNotificationPages(status, open);
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];

  if (query.isPending) return <Loader size="sm" m="md" />;
  if (query.error) return <Text size="sm" c="red" p="sm">Could not load notifications.</Text>;
  if (items.length === 0) {
    return (
      <Text size="sm" c="dimmed" p="sm">
        {status === 'unread' ? 'No unread notifications' : 'No read notifications yet'}
      </Text>
    );
  }
  return (
    <Stack gap={0}>
      <ScrollArea h={320} type="auto" offsetScrollbars>
        {items.map((item) => (
          <UnstyledButton
            key={item.id}
            onClick={() => onOpenItem(item)}
            px="sm"
            py="xs"
            w="100%"
            style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}
          >
            <Text size="sm" fw={item.read ? 400 : 600}>
              {item.message}
            </Text>
            <Text size="xs" c="dimmed">
              {new Date(item.createdAt).toLocaleString()}
            </Text>
          </UnstyledButton>
        ))}
      </ScrollArea>
      {query.hasNextPage && (
        <Button variant="subtle" size="compact-sm" m="xs" loading={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
          Load more
        </Button>
      )}
    </Stack>
  );
}

/**
 * The bell: a count that polls every minute, and a popover with Unread (shown first) and Read
 * tabs. Each tab loads one page at a time and only when it is viewed. `tone="light"` for the
 * indigo sidebar.
 */
export function NotificationBell({ tone = 'dark' }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [opened, setOpened] = useState(false);
  const [tab, setTab] = useState('unread');
  const unread = useUnreadCount().data ?? 0;
  const refresh = () => queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
  const markRead = useMutation({
    mutationFn: (id) => apiFetch(`/v1/notifications/${id}/read`, { method: 'POST' }),
    onSuccess: refresh,
  });
  const markAllRead = useMutation({
    mutationFn: () => apiFetch('/v1/notifications/read-all', { method: 'POST' }),
    onSuccess: refresh,
  });

  function openItem(item) {
    if (!item.read) markRead.mutate(item.id);
    setOpened(false);
    if (item.link) navigate(item.link);
  }

  return (
    <Popover opened={opened} onChange={setOpened} position="bottom-end" width={340} shadow="md" trapFocus={false}>
      <Popover.Target>
        <Indicator label={unread} size={16} disabled={unread === 0} offset={4} color="kumkum">
          <ActionIcon
            variant="subtle"
            size="lg"
            color={tone === 'light' ? 'gray.0' : 'indigo'}
            aria-label={unreadLabel(unread)}
            onClick={() => setOpened((o) => !o)}
          >
            <BellIcon />
          </ActionIcon>
        </Indicator>
      </Popover.Target>
      <Popover.Dropdown p={0}>
        <Tabs value={tab} onChange={(v) => setTab(v ?? 'unread')}>
          <Group justify="space-between" px="sm" pt="xs" wrap="nowrap">
            <Tabs.List>
              <Tabs.Tab value="unread">Unread{unread > 0 ? ` (${unread})` : ''}</Tabs.Tab>
              <Tabs.Tab value="read">Read</Tabs.Tab>
            </Tabs.List>
            {tab === 'unread' && unread > 0 && (
              <Button variant="subtle" size="compact-sm" onClick={() => markAllRead.mutate()} loading={markAllRead.isPending}>
                Mark all as read
              </Button>
            )}
          </Group>
          <Tabs.Panel value="unread">
            <NotificationList status="unread" open={opened && tab === 'unread'} onOpenItem={openItem} />
          </Tabs.Panel>
          <Tabs.Panel value="read">
            <NotificationList status="read" open={opened && tab === 'read'} onOpenItem={openItem} />
          </Tabs.Panel>
        </Tabs>
      </Popover.Dropdown>
    </Popover>
  );
}
