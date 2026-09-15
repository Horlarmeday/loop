'use client';

import { useSyncExternalStore } from 'react';
import { Button } from './button';

let isHydrated = false;

function subscribe(onStoreChange: () => void) {
  if (typeof window === 'undefined') return () => {};

  isHydrated = true;
  onStoreChange();

  window.addEventListener('storage', onStoreChange);
  const observer = new MutationObserver((mutations) => {
    for (const m of mutations) {
      if (m.attributeName === 'data-theme') {
        onStoreChange();
      }
    }
  });
  observer.observe(document.documentElement, { attributes: true });

  return () => {
    window.removeEventListener('storage', onStoreChange);
    observer.disconnect();
  };
}

function getSnapshot(): 'dark' | 'light' {
  if (!isHydrated || typeof document === 'undefined') {
    return 'dark';
  }
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

function getServerSnapshot(): 'dark' | 'light' {
  return 'dark';
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = next;
    }
    try {
      localStorage.setItem('loop-theme', next);
    } catch {}
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('storage'));
    }
  };

  return (
    <Button
      variant="ghost"
      type="button"
      onClick={toggle}
      suppressHydrationWarning
      aria-pressed={theme === 'light'}
      className="text-text-secondary hover:text-text-primary h-9 min-h-[36px] px-2 font-mono text-xs"
    >
      {theme === 'light' ? 'Dark' : 'Light'}
    </Button>
  );
}
