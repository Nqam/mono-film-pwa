import { registerSW } from 'virtual:pwa-register';

export interface RemoteVersionInfo {
  version: string;
  buildTime: string;
  buildId: string;
}

let swRegistration: ServiceWorkerRegistration | undefined;
let updateSWFn: ((reloadPage?: boolean) => Promise<void>) | undefined;
let onNeedRefreshCb: (() => void) | undefined;

export function initPwaUpdater(onNeedRefresh: () => void): void {
  onNeedRefreshCb = onNeedRefresh;
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  updateSWFn = registerSW({
    immediate: true,
    onNeedRefresh() {
      onNeedRefreshCb?.();
    },
    onRegisteredSW(_swUrl, r) {
      swRegistration = r;
    },
  });
}

export async function fetchRemoteVersion(): Promise<RemoteVersionInfo | null> {
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as RemoteVersionInfo;
  } catch {
    return null;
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

  const hasNewBuild = remote.buildId !== __BUILD_ID__;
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
      window.location.reload();
    }, 250);
    return { status: 'updated', remote };
  }

  return { status: 'up-to-date', remote };
}
