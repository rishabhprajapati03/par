// Only for the notification that someone is waiting. Android shows one only
// through a worker. It stores nothing and never touches what pages load.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((pages) =>
        pages.find((p) => new URL(p.url).pathname === "/call")?.focus(),
      ),
  );
});
