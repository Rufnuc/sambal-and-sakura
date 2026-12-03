"use client";

import { ThemeProvider } from "next-themes";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/lib/store/auth";
import { LanguageProvider } from "@/lib/i18n/context";
import { AutoTranslator } from "@/components/i18n/auto-translator";
import { BrandProvider, type BrandInfo } from "@/components/brand/logo";

export function Providers({ children, brand = null }: { children: ReactNode; brand?: BrandInfo | null }) {
  useEffect(() => {
    // Hydrate the signed-in user from the session cookie.
    useAuth.getState().refresh();
  }, []);

  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="light"
      enableSystem
      disableTransitionOnChange
    >
      <BrandProvider value={brand}>
        <LanguageProvider>
          <AutoTranslator />
          {children}
        </LanguageProvider>
      </BrandProvider>
    </ThemeProvider>
  );
}
