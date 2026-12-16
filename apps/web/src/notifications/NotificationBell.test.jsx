import { test, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { server } from '../test/server.js';
import { renderApp } from '../test/setup.js';

const admin = { id: '1', name: 'Owner', email: 'o@x.com', roles: ['admin'], permissions: ['users.manage', 'settings.edit'] };
const note = (i, read = false) => ({ id: `n${i}`, event: 'e', message: `Note ${i}`, link: null, read, createdAt: '2026-10-22T06:00:00Z' });

test('the dropdown opens on Unread and loads Read only when that tab is viewed', async () => {
  const requested = [];
  server.use(
    http.get('/v1/auth/me', () => HttpResponse.json(admin)),
    http.get('/v1/notifications', ({ request }) => {
      const status = new URL(request.url).searchParams.get('status') ?? 'unread';
      requested.push(status);
      return HttpResponse.json(status === 'unread'
        ? { items: [note(1)], nextCursor: null, unreadCount: 1 }
        : { items: [note(9, true)], nextCursor: null, unreadCount: 1 });
    }),
  );
  renderApp('/');
  await userEvent.click(await screen.findByLabelText('1 unread notification'));
  expect(await screen.findByText('Note 1')).toBeInTheDocument();
  expect(requested).not.toContain('read');
  await userEvent.click(screen.getByRole('tab', { name: 'Read' }));
  expect(await screen.findByText('Note 9')).toBeInTheDocument();
  expect(requested).toContain('read');
});

test('a long unread list loads one page at a time', async () => {
  const cursors = [];
  server.use(
    http.get('/v1/auth/me', () => HttpResponse.json(admin)),
    http.get('/v1/notifications', ({ request }) => {
      const url = new URL(request.url);
      if (url.searchParams.get('limit') === '1') return HttpResponse.json({ items: [], nextCursor: null, unreadCount: 20 });
      const cursor = url.searchParams.get('cursor');
      cursors.push(cursor);
      return cursor
        ? HttpResponse.json({ items: [note(16)], nextCursor: null, unreadCount: 20 })
        : HttpResponse.json({ items: [note(1)], nextCursor: 'next', unreadCount: 20 });
    }),
  );
  renderApp('/');
  await userEvent.click(await screen.findByLabelText('20 unread notifications'));
  expect(await screen.findByText('Note 1')).toBeInTheDocument();
  expect(screen.queryByText('Note 16')).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
  expect(await screen.findByText('Note 16')).toBeInTheDocument();
  expect(cursors).toEqual([null, 'next']);
});
