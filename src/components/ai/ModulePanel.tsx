'use client';
import type { ReactNode } from 'react';
import type { AIModuleKey } from '@/components/icons/TerminalIcons';

/** Only mount the active tab — avoids 9 heavy panels in the DOM at once. */
export function ModulePanel({
  moduleKey,
  activeModule,
  children,
}: {
  moduleKey: AIModuleKey;
  activeModule: AIModuleKey;
  children: ReactNode;
}) {
  if (activeModule !== moduleKey) return null;
  return (
    <div id={`panel-${moduleKey}`} role="tabpanel">
      {children}
    </div>
  );
}
