import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { TallyoBridgeProvider } from '@tallyo/ui';
import { DesktopApp } from './App.js';
import { resolveDesktopBridge } from './bridge.js';
import './theme.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: false,
    },
  },
});

const bridge = resolveDesktopBridge();

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <MotionConfig reducedMotion="user">
        <QueryClientProvider client={queryClient}>
          <TallyoBridgeProvider bridge={bridge}>
            <DesktopApp />
            <Toaster
              position="bottom-right"
              toastOptions={{
                style: {
                  background: 'var(--bg-surface)',
                  color: 'var(--text)',
                  border: '1px solid var(--border)',
                  boxShadow: 'var(--elev-pop)',
                },
              }}
            />
          </TallyoBridgeProvider>
        </QueryClientProvider>
      </MotionConfig>
    </StrictMode>,
  );
}
