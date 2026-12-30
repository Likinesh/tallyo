import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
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
          </TallyoBridgeProvider>
        </QueryClientProvider>
      </MotionConfig>
    </StrictMode>,
  );
}
