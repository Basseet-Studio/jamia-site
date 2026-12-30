"use client";
/** Death / Birth / Marriage tab strip shown on every registry screen. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { useT } from "@/lib/i18n";

const TABS: { href: string; labelKey: string }[] = [
  { href: "/death-registry", labelKey: "nav.deathRegistry" },
  { href: "/birth-registry", labelKey: "nav.birthRegistry" },
  { href: "/marriage-registry", labelKey: "nav.marriageRegistry" },
];

export function RegistryTabs() {
  const pathname = usePathname();
  const t = useT();
  return (
    <nav className="flex flex-wrap items-center gap-1 border-b pb-2">
      {TABS.map((tab) => {
        const active =
          pathname === tab.href || pathname?.startsWith(tab.href + "/");
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm",
              active
                ? "bg-muted font-medium"
                : "text-muted-foreground hover:bg-muted",
            )}
          >
            {t(tab.labelKey)}
          </Link>
        );
      })}
    </nav>
  );
}
