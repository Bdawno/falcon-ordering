"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "./use-auth";

export function AuthSessionProvider({ children }: { children: React.ReactNode }) {
  const { session, isLoading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && session?.user?.mustChangePassword && pathname !== "/change-password") {
      router.replace("/change-password");
    }
  }, [isLoading, pathname, router, session]);

  return <>{children}</>;
}
