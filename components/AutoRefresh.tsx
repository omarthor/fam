'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

// Re-fetches the page every few seconds while it is visible, so several phones on the same
// list see each other's changes. Stops when the tab is hidden.
export default function AutoRefresh({ seconds = 8 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') router.refresh(); };
    const id = setInterval(tick, seconds * 1000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', tick); };
  }, [router, seconds]);
  return null;
}
