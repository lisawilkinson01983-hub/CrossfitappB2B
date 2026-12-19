"use client";

import { SessionProvider } from "next-auth/react";
import type { ReactNode } from "react";
import { NativePush } from "@/components/NativePush";
import { NavDepthTracker } from "@/components/NavDepthTracker";
import { NativeShareReceiver } from "@/components/NativeShareReceiver";
import { StaleBuildRecovery } from "@/components/StaleBuildRecovery";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <NativePush />
      <NavDepthTracker />
      <NativeShareReceiver />
      <StaleBuildRecovery />
      {children}
    </SessionProvider>
  );
}
