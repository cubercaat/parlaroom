// Service worker: shows study reminders sent by the server and opens the right page on click.
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { title: 'Parlaroom', body: event.data?.text() || '' }; }
  event.waitUntil(self.registration.showNotification(data.title || 'Parlaroom', {
    body: data.body || '',
    icon: '/favicon.svg',
    badge: '/favicon.svg',
    data: { link: data.link || '/plan' },
    tag: 'parlaroom-reminder',
    renotify: true,
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.link || '/plan', self.location.origin).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = wins.find((w) => w.url.startsWith(self.location.origin));
    if (open) { await open.focus(); open.navigate(url); } else await self.clients.openWindow(url);
  })());
});
