import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/authStore";
import { usePermissions } from '@/hooks/usePermissions';
import { useLivestockNotOffered } from '@/hooks/useCatalogue';
import type { PermissionCan } from '@/lib/permissions';
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  ExternalLink,
  BookOpen,
  LayoutDashboard,
  Building2,
  BarChart3,
  Activity,
  CloudRain,
  Users,
  FileText,
  DollarSign,
  MapPin,
  AlertTriangle,
  UserCog,
  Download,
  Menu,
  X,
  ChevronDown,
  ClipboardCheck,
  Mail,
  Landmark,
  PiggyBank,
  ClipboardPlus,
  Newspaper,
  Code2,
  Sprout,
  Settings,
  PackageSearch,
  ScrollText,
} from "lucide-react";
import { docsUrl } from "@/lib/docs";
import { isBaseSettlementEnabled } from "@/lib/explorer";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

interface NavItem {
  title: string;
  href: string;
  icon: React.ElementType;
  children?: { title: string; href: string }[];
  adminOnly?: boolean;
  /** Backend permission required to see this item (preferred over adminOnly). */
  permission?: string;
  /** A derived capability flag required to see this item. */
  can?: keyof PermissionCan;
  /**
   * Renders a plain anchor to another origin instead of a react-router Link, and opens it in a
   * new tab. `href` must be an absolute URL. An item that is external is only ever added to the
   * list when its destination is actually configured — see docsUrl().
   */
  external?: boolean;
  /**
   * A livestock (IBLI) surface. Hidden in a market whose catalogue lists no livestock (Ghana):
   * the line is not offered there at all, so a nav entry would only lead to a "not offered" page.
   */
  livestock?: boolean;
  /**
   * A Base-only surface (the PlatformTreasury contract). Hidden while Base settlement is retired
   * (VITE_BASE_SETTLEMENT_ENABLED unset): its data is read from a chain MicroCrop no longer runs.
   */
  baseOnly?: boolean;
}

const platformNavItems: NavItem[] = [
  { title: "Dashboard", href: "/platform/dashboard", icon: LayoutDashboard },
  { title: "Organizations", href: "/platform/organizations", icon: Building2 },
  { title: "Insurance Units", href: "/platform/insurance-units", icon: MapPin },
  { title: "Product Catalogue", href: "/platform/catalogue", icon: PackageSearch },
  { title: "Treasury", href: "/platform/treasury", icon: Landmark, baseOnly: true },
  { title: "KYB Review", href: "/platform/kyb-review", icon: ClipboardCheck },
  { title: "Invitations", href: "/platform/invitations", icon: Mail },
  { title: "Blog", href: "/platform/blog", icon: Newspaper },
  {
    title: "Analytics",
    href: "/platform/analytics",
    icon: BarChart3,
    children: [
      { title: "Revenue", href: "/platform/analytics/revenue" },
      { title: "Policies", href: "/platform/analytics/policies" },
      { title: "Farmers", href: "/platform/analytics/farmers" },
      { title: "Payouts", href: "/platform/analytics/payouts" },
      { title: "Damage", href: "/platform/analytics/damage" },
    ],
  },
  { title: "Activity Log", href: "/platform/activity", icon: Activity },
  { title: "Weather Stations", href: "/platform/weather-stations", icon: CloudRain },
];

const orgNavItems: NavItem[] = [
  { title: "Dashboard", href: "/org/dashboard", icon: LayoutDashboard, permission: "dashboard:read" },
  { title: "Field Onboarding", href: "/org/onboard", icon: ClipboardPlus, permission: "farmer:create" },
  { title: "Livestock Onboarding", href: "/org/livestock-onboard", icon: ClipboardPlus, permission: "herd:create", livestock: true },
  { title: "Farmers", href: "/org/farmers", icon: Users, permission: "farmer:read" },
  { title: "Policies", href: "/org/policies", icon: FileText, permission: "policy:read" },
  // The Determination plan's one deliverable. /org/determinations and its detail page have
  // existed, routed and permission-gated, with no way to reach them but typing the URL — so the
  // product MicroCrop actually sells was the only thing the sidebar did not mention. Placed
  // directly after Policies because for a Tier 1 partner the determination IS the product: the
  // partner settles the farmer itself and MicroCrop's deliverable is this signed record.
  { title: "Determinations", href: "/org/determinations", icon: ScrollText, permission: "determination:read" },
  { title: "Payouts", href: "/org/payouts", icon: DollarSign, permission: "payout:read" },
  { title: "Plots", href: "/org/plots", icon: MapPin, permission: "plot:read" },
  { title: "Herds", href: "/org/herds", icon: MapPin, permission: "herd:read", livestock: true },
  { title: "Forage Alerts", href: "/org/forage-alerts", icon: Sprout, permission: "satellite:read", livestock: true },
  { title: "Damage", href: "/org/damage", icon: AlertTriangle, permission: "damage:read" },
  { title: "Financials", href: "/org/financials", icon: BarChart3, permission: "financials:read" },
  { title: "Reserve", href: "/org/reserve", icon: PiggyBank, permission: "reserve:read" },
  { title: "Staff", href: "/org/staff", icon: UserCog, can: "manageStaff" },
  { title: "Developers", href: "/org/developers", icon: Code2, adminOnly: true },
  { title: "Export", href: "/org/export", icon: Download, can: "exportData" },
  { title: "Activity", href: "/org/activity", icon: Activity, permission: "dashboard:read" },
  // Verification (KYB) is a TAB inside Settings now — see pages/org/SettingsPage for why it
  // stopped being a top-level, signup-shaped step. Discovery for an unverified org does not
  // depend on this item: KybGatingBanner sits on every gated page and the dashboard carries a
  // direct CTA, both pointing at /org/settings/verification.
  { title: "Settings", href: "/org/settings", icon: Settings, adminOnly: true },
];

/**
 * The outbound docs link, appended to a nav list only when a docs site is actually configured.
 *
 * No permission gate: every org role benefits from the integration guides, and the docs are a
 * public site — gating them would only hide them from the engineer most likely to need them.
 *
 * Returns the list unchanged when VITE_DOCS_URL is unset, so an undeployed docs site produces
 * NO nav item at all rather than one that leads nowhere.
 */
function withDocsLink(items: NavItem[]): NavItem[] {
  const url = docsUrl();
  if (!url) return items;
  return [...items, { title: "API docs", href: url, icon: BookOpen, external: true }];
}

interface AppSidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AppSidebar({ isOpen, onClose }: AppSidebarProps) {
  const location = useLocation();
  const { user, isPlatformAdmin } = useAuthStore();
  const perms = usePermissions();
  // Only a POSITIVELY known "no livestock here" hides the livestock items; while the market or
  // catalogue is loading they stay, so a Kenyan partner's nav does not reshuffle on load.
  const livestockNotOffered = useLivestockNotOffered() !== null;
  const [openGroups, setOpenGroups] = useState<string[]>([]);

  // Show a nav item only if the user's permissions clear its gate. Enforcement is
  // server-side; this hides what a role can't use so it isn't offered a dead link.
  // The docs link is appended AFTER permission filtering, not before: it carries no permission
  // and must not be dropped by a rule meant for in-app routes.
  const navItems = withDocsLink(
    (isPlatformAdmin() ? platformNavItems : orgNavItems).filter((item) => {
      if (item.livestock && livestockNotOffered) return false;
      if (item.baseOnly && !isBaseSettlementEnabled()) return false;
      if (item.adminOnly) return perms.isAdmin;
      if (item.can) return perms.can[item.can];
      if (item.permission) return perms.has(item.permission);
      return true;
    })
  );

  const toggleGroup = (title: string) => {
    setOpenGroups((prev) =>
      prev.includes(title)
        ? prev.filter((t) => t !== title)
        : [...prev, title]
    );
  };

  const isActive = (href: string) => {
    return location.pathname === href || location.pathname.startsWith(href + "/");
  };

  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-background/80 backdrop-blur-sm lg:hidden"
          onClick={onClose}
          onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
          role="presentation"
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r bg-sidebar transition-transform duration-300 lg:static lg:translate-x-0",
          isOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        {/* Logo */}
        <div className="flex h-16 items-center justify-between border-b px-4">
          <Link to="/" className="flex items-center gap-2">
            <img
              src="/microcropsymb.png"
              alt="MicroCrop"
              width={32}
              height={32}
              className="h-8 w-8 object-contain"
              loading="lazy"
            />
            <span className="text-lg font-bold text-sidebar-foreground">MicroCrop</span>
          </Link>
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={onClose} aria-label="Close sidebar">
            <X className="h-5 w-5" aria-hidden="true" />
          </Button>
        </div>

        {/* Navigation */}
        <ScrollArea className="flex-1 px-3 py-4">
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              const hasChildren = item.children && item.children.length > 0;
              const isGroupOpen = openGroups.includes(item.title);

              if (hasChildren) {
                return (
                  <Collapsible
                    key={item.title}
                    open={isGroupOpen || item.children?.some((c) => isActive(c.href))}
                    onOpenChange={() => toggleGroup(item.title)}
                  >
                    <CollapsibleTrigger asChild>
                      <Button
                        variant="ghost"
                        className={cn(
                          "w-full justify-between text-sidebar-foreground transition-all duration-200 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                          item.children?.some((c) => isActive(c.href)) && "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                        )}
                      >
                        <span className="flex items-center gap-3">
                          <Icon className="h-4 w-4" aria-hidden="true" />
                          {item.title}
                        </span>
                        <ChevronDown
                          className={cn(
                            "h-4 w-4 transition-transform",
                            (isGroupOpen || item.children?.some((c) => isActive(c.href))) && "rotate-180"
                          )}
                          aria-hidden="true"
                        />
                      </Button>
                    </CollapsibleTrigger>
                    <CollapsibleContent className="ml-4 mt-1 space-y-1 border-l pl-4">
                      {item.children?.map((child) => (
                        <Button
                          key={child.href}
                          variant="ghost"
                          size="sm"
                          asChild
                          className={cn(
                            "w-full justify-start text-sidebar-foreground transition-all duration-200 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                            isActive(child.href) &&
                              "bg-gradient-to-r from-sidebar-primary to-sidebar-primary/80 text-sidebar-primary-foreground shadow-sm hover:from-sidebar-primary/90 hover:to-sidebar-primary/70 hover:text-sidebar-primary-foreground font-medium"
                          )}
                        >
                          <Link to={child.href} onClick={onClose}>
                            {child.title}
                          </Link>
                        </Button>
                      ))}
                    </CollapsibleContent>
                  </Collapsible>
                );
              }

              // Another origin (the docs site). A react-router Link would resolve it against
              // the dashboard and 404; this must be a real anchor. noopener/noreferrer because
              // target=_blank otherwise hands the opened page a reference to this window.
              if (item.external) {
                return (
                  <Button
                    key={item.href}
                    variant="ghost"
                    asChild
                    className="w-full justify-start text-sidebar-foreground transition-all duration-200 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  >
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={onClose}
                      className="flex items-center gap-3"
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span className="flex-1 text-left">{item.title}</span>
                      <ExternalLink className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
                      <span className="sr-only">(opens in a new tab)</span>
                    </a>
                  </Button>
                );
              }

              return (
                <Button
                  key={item.href}
                  variant="ghost"
                  asChild
                  className={cn(
                    "w-full justify-start text-sidebar-foreground transition-all duration-200 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                    active &&
                      "bg-gradient-to-r from-sidebar-primary to-sidebar-primary/80 text-sidebar-primary-foreground shadow-sm hover:from-sidebar-primary/90 hover:to-sidebar-primary/70 hover:text-sidebar-primary-foreground font-medium"
                  )}
                >
                  <Link to={item.href} onClick={onClose} className="flex items-center gap-3">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {item.title}
                  </Link>
                </Button>
              );
            })}
          </nav>
        </ScrollArea>

        {/* User Info */}
        <div className="border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {isPlatformAdmin() ? (
            <Link
              to="/platform/profile"
              onClick={onClose}
              className="flex items-center gap-3 rounded-md p-1 -m-1 hover:bg-sidebar-accent"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary">
                {user?.firstName?.[0]}
                {user?.lastName?.[0]}
              </div>
              <div className="flex-1 overflow-hidden">
                <p className="truncate text-sm font-medium text-sidebar-foreground">
                  {user?.firstName} {user?.lastName}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {user?.displayRole || user?.role.replace(/_/g, " ")}
                </p>
              </div>
            </Link>
          ) : (
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary">
                {user?.firstName?.[0]}
                {user?.lastName?.[0]}
              </div>
              <div className="flex-1 overflow-hidden">
                <p className="truncate text-sm font-medium text-sidebar-foreground">
                  {user?.firstName} {user?.lastName}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {user?.role.replace(/_/g, " ")}
                </p>
              </div>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}

export function SidebarTrigger({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="ghost" size="icon" className="lg:hidden" onClick={onClick} aria-label="Open sidebar">
      <Menu className="h-5 w-5" aria-hidden="true" />
    </Button>
  );
}
