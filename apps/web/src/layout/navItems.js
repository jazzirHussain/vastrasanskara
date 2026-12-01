import {
  IconAddressBook,
  IconAdjustmentsHorizontal,
  IconBuildingBank,
  IconCalendarEvent,
  IconFileImport,
  IconFileSpreadsheet,
  IconHome2,
  IconLayoutKanban,
  IconNeedleThread,
  IconPackage,
  IconSpeakerphone,
  IconPhoneCall,
  IconPlus,
  IconReceipt2,
  IconReceiptRupee,
  IconRocket,
  IconTags,
  IconTool,
  IconUsersGroup,
} from '@tabler/icons-react';

/**
 * Main navigation. `permission` hides an item from users without it; `untilLive` hides it once the
 * branch is live. On phones, `phone` places
 * it in the bottom bar ('bar'; only the first four permitted ones fit, the rest go under More), as the raised centre button ('primary') or under More ('more').
 */
export const navItems = [
  { label: 'Home', path: '/', icon: IconHome2, phone: 'bar' },
  { label: 'Orders', path: '/orders', permission: 'orders.read.own', icon: IconNeedleThread, phone: 'bar' },
  { label: 'Bills', path: '/bills', permission: 'money.view', icon: IconReceipt2, phone: 'bar' },
  { label: 'Customers', path: '/customers', permission: 'customers.read', icon: IconAddressBook, phone: 'bar' },
  { label: 'Enquiries', path: '/enquiries', permission: 'enquiries.write', icon: IconPhoneCall, phone: 'more' },
  { label: 'Appointments', path: '/appointments', permission: 'appointments.own', icon: IconCalendarEvent, phone: 'more' },
  { label: 'Production', path: '/production', permission: 'orders.read.own', icon: IconLayoutKanban, phone: 'bar' },
  { label: 'Expenses', path: '/expenses', permission: 'expenses.view', icon: IconReceiptRupee, phone: 'more' },
  { label: 'Marketing', path: '/marketing', permission: 'marketing.view', icon: IconSpeakerphone, phone: 'more' },
  { label: 'Stock', path: '/stock', permission: 'stock.view', icon: IconPackage, phone: 'more' },
  { label: 'New order', path: '/orders/new', permission: 'orders.write', icon: IconPlus, phone: 'primary' },
  { label: 'Price list', path: '/catalog', permission: 'catalog.manage', icon: IconTags, phone: 'more' },
  { label: 'Accounts', path: '/accounts', permission: 'periods.lock', icon: IconBuildingBank, phone: 'more' },
  { label: 'Reports', path: '/reports', permission: 'reports.export', icon: IconFileSpreadsheet, phone: 'more' },
  { label: 'Workshop', path: '/workshop', permission: 'workshop.manage', icon: IconTool, phone: 'more' },
  { label: 'Users', path: '/users', permission: 'users.manage', icon: IconUsersGroup, phone: 'more' },
  { label: 'Settings', path: '/settings', permission: 'settings.edit', icon: IconAdjustmentsHorizontal, phone: 'more' },
  { label: 'Go live', path: '/go-live', permission: 'settings.edit', icon: IconRocket, phone: 'more', untilLive: true },
  { label: 'Bring in records', path: '/imports', permission: 'imports.run', icon: IconFileImport, phone: 'more' },
];

/** The item the current page belongs to: the longest path that the location starts with. */
export function activePath(items, pathname) {
  const matches = items.filter((i) => i.path === pathname || (i.path !== '/' && pathname.startsWith(`${i.path}/`)));
  return matches.sort((a, b) => b.path.length - a.path.length)[0]?.path ?? null;
}
