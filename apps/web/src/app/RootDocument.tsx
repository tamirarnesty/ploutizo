import { HeadContent, ScriptOnce, Scripts } from '@tanstack/react-router';
import { HotkeysProvider } from '@tanstack/react-hotkeys';
import { ThemeProvider } from '@ploutizo/ui/components/theme-provider';
import { Toaster } from '@ploutizo/ui/components/sonner';
import { TooltipProvider } from '@ploutizo/ui/components/tooltip';
import { AppDevtools } from '@/components/devtools/AppDevtools';
import { KeyboardOverlap } from '@/pwa/KeyboardOverlap';
import { ThemeColorSync } from '@/pwa/ThemeColorSync';
import { themeColorMetas } from '@/pwa/theme-color';
import { TIME_ZONE_SCRIPT } from '@/lib/time-zone/visitor-time-zone';
import { AppAuthShell } from './AppAuthShell';
import type { ReactNode } from 'react';

export const RootDocument = ({ children }: { children: ReactNode }) => {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {themeColorMetas.map((meta) => (
          <meta key={meta.media} {...meta} />
        ))}
        <HeadContent />
        {/* Paint the page once, with all its content, instead of growing as HTML arrives. */}
        <link rel="expect" href="#page-end" blocking="render" />
        <ScriptOnce>{TIME_ZONE_SCRIPT}</ScriptOnce>
      </head>
      <body>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
          storageKey="theme"
        >
          <HotkeysProvider>
            <TooltipProvider delay={500}>
              <ThemeColorSync />
              <KeyboardOverlap />
              <AppAuthShell>
                {children}
                <Toaster />
                <AppDevtools />
              </AppAuthShell>
            </TooltipProvider>
          </HotkeysProvider>
        </ThemeProvider>
        <div id="page-end" hidden />
        <Scripts />
      </body>
    </html>
  );
};
