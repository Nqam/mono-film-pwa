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

  let reg = swRegistration;
  if (!reg && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      reg = await navigator.serviceWorker.getRegistration();
      swRegistration = reg;
    } catch {
      // Ignore
    }
  }

  // If offline and no waiting SW is ready, report offline
  if (!remote && !reg?.waiting) {
    return { status: 'offline', remote: null };
  }

  const hasNewBuild = isRemoteNewer(remote);
  if (reg && remote) {
    try {
      await reg.update();
    } catch {
      // Continue
    }
  }

  // Wait briefly if a new SW is actively installing so we don't race/wipe its precache
  if (reg?.installing) {
    await new Promise<void>((resolve) => {
      const worker = reg!.installing!;
      const done = () => {
        window.clearTimeout(timer);
        worker.removeEventListener('statechange', onState);
        resolve();
      };
      const onState = () => {
        if (worker.state === 'installed' || worker.state === 'activated' || worker.state === 'redundant') {
          done();
        }
      };
      const timer = window.setTimeout(done, 4500);
      worker.addEventListener('statechange', onState);
    });
  }

  if (hasNewBuild || reg?.waiting) {
    if ('caches' in window) {
      try {
        const keys = await caches.keys();
        // Keep heavy WASM decoder cache intact; Workbox manages precache cleanup safely
        await Promise.all(
          keys
            .filter((k) => !k.includes('mono-heif-decoder'))
            .map((k) => caches.delete(k)),
        );
      } catch {
        // Ignore
      }
    }

    let reloaded = false;
    const reloadOnce = () => {
      if (reloaded) return;
      reloaded = true;
      const suffix = remote?.buildId ? `?v=${remote.buildId}` : `?v=${Date.now()}`;
      window.location.replace(`${window.location.pathname}${suffix}`);
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', reloadOnce, { once: true });
    }
    if (updateSWFn) {
      try {
        await updateSWFn(true);
      } catch {
        // Fallback timer below handles reload
      }
    }
    window.setTimeout(reloadOnce, 1200);
    return { status: 'updated', remote };
  }

  return { status: 'up-to-date', remote };
}
