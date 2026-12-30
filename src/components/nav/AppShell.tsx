"use client";
/**
 * AppShell — global nav: Dashboard / Households / Expenses / Recurring / Settings,
 * admin identity, sign-out.
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuth } from "@/lib/hooks/useAuth";
import { usePermissions } from "@/lib/hooks/usePermissions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { admin, signOut } = useAuth();
  const { isFullAdmin } = usePermissions();
  const t = useT();

  // Clerks only need Households (to add HH/families). Full admins get everything.
  const navItems: { href: string; labelKey: string }[] = isFullAdmin
    ? [
        { href: "/dashboard", labelKey: "nav.dashboard" },
        { href: "/households", labelKey: "nav.households" },
        { href: "/contributions", labelKey: "nav.contributions" },
        { href: "/expenses", labelKey: "nav.expenses" },
        { href: "/recurring", labelKey: "nav.recurring" },
        { href: "/calendar", labelKey: "nav.calendar" },
        { href: "/death-registry", labelKey: "nav.registries" },
        { href: "/settings", labelKey: "nav.settings" },
        { href: "/debug", labelKey: "nav.debug" },
      ]
    : [{ href: "/households", labelKey: "nav.households" }];

  const onRegistry =
    (pathname?.startsWith("/death-registry") ||
      pathname?.startsWith("/birth-registry") ||
      pathname?.startsWith("/marriage-registry")) ??
    false;

  // Block deep-links to settings/debug/registries for clerks.
  useEffect(() => {
    if (isFullAdmin) return;
    if (
      pathname?.startsWith("/settings") ||
      pathname?.startsWith("/debug") ||
      onRegistry
    ) {
      router.replace("/households");
    }
  }, [isFullAdmin, pathname, router, onRegistry]);

  // Household detail family rows need more horizontal room for action buttons.
  const wideContent = (pathname?.startsWith("/households") ?? false) || onRegistry;
  const contentMaxWidth = wideContent ? "max-w-screen-2xl" : "max-w-6xl";

  return (
    <div className="flex min-h-screen min-w-0 flex-col overflow-x-hidden">
      <header className="min-w-0 border-b">
        <div className="flex w-full min-w-0 flex-nowrap items-center gap-6 overflow-x-auto px-4 py-3">
          <Link
            href={isFullAdmin ? "/dashboard" : "/households"}
            className="shrink-0 whitespace-nowrap text-base font-semibold"
          >
            {t("brand.name")}
          </Link>
          <nav className="flex shrink-0 flex-nowrap items-center gap-2">
            {navItems.map((it) => {
              const active =
                it.labelKey === "nav.registries"
                  ? onRegistry
                  : pathname === it.href ||
                    pathname?.startsWith(it.href + "/");
              return (
                <Link
                  key={it.href}
                  href={it.href}
                  className={cn(
                    "shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-sm uppercase tracking-wide",
                    active
                      ? "bg-muted font-medium"
                      : "text-muted-foreground hover:bg-muted",
                  )}
                >
                  {t(it.labelKey)}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex shrink-0 flex-nowrap items-center gap-3">
            {admin ? (
              <span className="shrink-0 whitespace-nowrap text-sm text-muted-foreground">
                {admin.displayName} · {admin.email}
                {admin.role === "clerk" ? " · clerk" : ""}
              </span>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={async () => {
                await signOut();
                router.replace("/sign-in");
              }}
            >
              {t("common.signOut")}
            </Button>
          </div>
        </div>
      </header>
      <main
        className={cn(
          "mx-auto w-full min-w-0 flex-1 px-4 py-6",
          contentMaxWidth,
        )}
      >
        {children}
      </main>
    </div>
  );
}
