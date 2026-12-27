export function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.fullscreenEnabled ||
      (document as unknown as { webkitFullscreenEnabled?: boolean }).webkitFullscreenEnabled
  );
}

export function isCurrentlyFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.fullscreenElement ||
      (document as unknown as { webkitFullscreenElement?: Element }).webkitFullscreenElement
  );
}

export async function toggleLandscapeFullscreen(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  try {
    if (isCurrentlyFullscreen()) {
      if (document.exitFullscreen) {
        await document.exitFullscreen();
      } else {
        const webkitExit = (document as unknown as { webkitExitFullscreen?: () => Promise<void> })
          .webkitExitFullscreen;
        if (webkitExit) await webkitExit.call(document);
      }
      return false;
    }

    const root = document.documentElement;
    if (root.requestFullscreen) {
      await root.requestFullscreen({ navigationUI: 'hide' }).catch(() => root.requestFullscreen());
    } else {
      const webkitReq = (root as unknown as { webkitRequestFullscreen?: () => Promise<void> })
        .webkitRequestFullscreen;
      if (webkitReq) await webkitReq.call(root);
    }

    // Best-effort landscape lock on supported mobile browsers (e.g., Android Chrome)
    const orient = screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
    if (orient && typeof orient.lock === 'function') {
      await orient.lock('landscape').catch(() => {});
    }
    return true;
  } catch {
    return isCurrentlyFullscreen();
  }
}
