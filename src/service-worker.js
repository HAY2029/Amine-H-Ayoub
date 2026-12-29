const PAGE_IMAGE_CACHE = "mushaf-pages-v1";
const PAGE_IMAGE_PATH = /\/pages\/[^/]+\.(?:jpe?g|png|webp)$/i;

// صور صفحات المصحف: تُحفظ على الجهاز بعد أول تحميل كامل، وتُقرأ من الجهاز دائماً
// (حتى عند وجود إنترنت) — فلا يفشل فتح الصفحة إذا انقطع الاتصال أثناء التحميل.
const isPageImageRequest = (url) => {
  if (!PAGE_IMAGE_PATH.test(url.pathname)) return false;
  if (url.origin === self.location.origin) return true;
  return url.hostname.includes("huggingface.co");
};

const isUsableResponse = (response) =>
  !!response && (response.ok || response.type === "opaque");

const fetchPageWithRetry = async (request) => {
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(request);
      if (isUsableResponse(response)) return response;
      lastError = new Error("HTTP " + (response ? response.status : "error"));
      const status = response ? response.status : 0;
      if (status >= 400 && status < 500 && status !== 408 && status !== 429) {
        return response;
      }
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error("network error");
};

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (!request || request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (!isPageImageRequest(url)) return;

  event.respondWith((async () => {
    let cache = null;
    try {
      cache = await caches.open(PAGE_IMAGE_CACHE);
    } catch {
      cache = null;
    }

    if (cache) {
      try {
        const cached = await cache.match(request, { ignoreSearch: true });
        if (cached) return cached;
      } catch {
        /* ignore */
      }
    }

    try {
      const response = await fetchPageWithRetry(request);
      if (cache && isUsableResponse(response) && (response.status === 200 || response.status === 0)) {
        try {
          await cache.put(request, response.clone());
        } catch {
          /* ignore quota errors */
        }
      }
      return response;
    } catch (error) {
      if (cache) {
        try {
          const fallback = await cache.match(request, { ignoreSearch: true });
          if (fallback) return fallback;
        } catch {
          /* ignore */
        }
      }
      return Response.error();
    }
  })());
});

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data?.json() || {};
  } catch {
    try {
      data = { body: event.data?.text() || "" };
    } catch {
      data = {};
    }
  }

  const title = data.title || "مصحف أيوب أمين";
  const options = {
    body: data.body || "",
    icon: data.icon || "/pwa-192x192.png",
    badge: "/pwa-192x192.png",
    dir: "rtl",
    lang: "ar",
    tag: data.tag || "mushaf-notification",
    renotify: true,
    data: { url: data.url || "/" },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = String((event.notification.data && event.notification.data.url) || "/");
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          try {
            client.navigate(targetUrl);
          } catch {
            /* ignore */
          }
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});

self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const sub = await self.registration.pushManager.subscribe(
          event.oldSubscription?.options || { userVisibleOnly: true }
        );
        const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        clients.forEach((client) =>
          client.postMessage({ type: "mushaf:push-resubscribed", subscription: sub })
        );
      } catch {
        /* ignore */
      }
    })()
  );
});

self.__WB_MANIFEST = [];
