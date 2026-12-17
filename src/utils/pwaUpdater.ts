import { registerSW } from 'virtual:pwa-register';

export interface RemoteVersionInfo {
  version: string;
  buildTime: string;
  buildId: string;
}

let swRegistration: ServiceWorkerRegistration | undefined;
let updateSWFn: ((reloadPage?: boolean) => Promise<void>) | undefined;
let onNeedRefreshCb: ((info?: RemoteVersionInfo) => void) | undefined;

export function isRemoteNewer(remote: RemoteVersionInfo | null | undefined): boolean {
  if (!remote || !remote.buildId) return false;
  return remote.buildId > __BUILD_ID__;
}

export function initPwaUpdater(onNeedRefresh: (info?: RemoteVersionInfo) => void): void {
  onNeedRefreshCb = onNeedRefresh;
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  updateSWFn = registerSW({
    immediate: true,
    onNeedRefresh() {
      void fetchRemoteVersion().then((remote) => {
        if (isRemoteNewer(remote)) {
          onNeedRefreshCb?.(remote ?? undefined);
        }
      });
    },
    onRegisteredSW(_swUrl, r) {
      swRegistration = r;
    },
  });
}

export async function fetchRemoteVersion(): Promise<RemoteVersionInfo | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return null;
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<RemoteVersionInfo>;
    if (typeof data?.version !== 'string' || typeof data?.buildId !== 'string') {
      return null;
    }
    return data as RemoteVersionInfo;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function checkAndApplyPwaUpdate(): Promise<{
  status: 'updated' | 'up-to-date' | 'offline';
  remote?: RemoteVersionInfo | null;
}> {
  const remote = await fetchRemoteVersion();
  if (!remote) {
    return { status: 'offline', remote: null };
  }

  const hasNewBuild = isRemoteNewer(remote);
  if (swRegistration) {
    try {
      await swRegistration.update();
    } catch {
      // Continue
    }
  }

  if (hasNewBuild || swRegistration?.waiting) {
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    if (updateSWFn) {
      await updateSWFn(true);
    }
    setTimeout(() => {
      window.location.replace(`${window.location.pathname}?v=${remote.buildId}`);
    }, 250);
    return { status: 'updated', remote };
  }

  return { status: 'up-to-date', remote };
}
