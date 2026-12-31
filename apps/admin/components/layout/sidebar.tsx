"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { LayoutDashboard, Users, Package, ClipboardList, Settings, LogOut, Shield, ChevronLeft, FolderTree, CreditCard, Banknote, Ticket, Bell, UserCog, FileSpreadsheet, ClipboardCheck, Image, Gift, Layout, MessageSquare, PackagePlus, Newspaper, Globe } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAdminAuth } from "@/store";
import { useAdminPermissions } from "@/hooks/useAdminPermissions";
import { areaForPath, canAccessArea } from "@/lib/admin-areas";
import { useState } from "react";

const NAV = [
  // Dashboard covers Analytics too. They were separate entries rendering the
  // same numbers from the same hook — seven of eleven stat cards duplicated —
  // so the business view became the "Business" tab of the platform overview,
  // with the visitor views (Traffic, Audience, Real-Time) as sibling tabs.
  { icon: LayoutDashboard, label: "Dashboard", href: "/dashboard" },
  { icon: Users, label: "Users", href: "/users" },
  // A complete, working KYC screen (legal name, GST/PAN, credit tier) that was
  // never in this nav, so the only way in was to type the URL. It reads the
  // same endpoint the rest of the console uses — it was simply invisible.
  // Buyers tab hidden from the nav on request; the /buyers route still exists.
  // { icon: Building2, label: "Buyers", href: "/buyers" },
  { icon: FileSpreadsheet, label: "Upload CSV File", href: "/csv-upload" },
  // Staging tool: clean, de-duplicate and approve a supplier list before it is uploaded.
  { icon: ClipboardCheck, label: "Catalogue Intake", href: "/catalogue-intake" },
  { icon: Package, label: "Products", href: "/products" },
  // Categories is a complete screen (list, search, create with a parent picker,
  // rename, delete) that was never in this nav, so the only way to reach it was
  // to type the URL. Uploads used to paper over that by creating any category a
  // CSV mentioned; now that they don't, this is where categories come from.
  // Placed next to Products, since a category is a property of one.
  { icon: FolderTree, label: "Categories", href: "/categories" },
  { icon: PackagePlus, label: "Product Requests", href: "/product-requests" },
  { icon: ClipboardList, label: "Orders", href: "/orders" },
  // Payments is where buyer payments are verified. It was a working page with
  // no way to reach it (never in this nav), so payments piled up unconfirmed —
  // and an order only becomes settleable once its payment is confirmed, so the
  // Settlements ledger stayed empty. Placed on the money path: Orders → Payments
  // → Settlements.
  { icon: CreditCard, label: "Payments", href: "/payments" },
  { icon: Layout, label: "Marketing", href: "/marketing" },
  { icon: Newspaper, label: "Blogs", href: "/blogs" },
  { icon: Globe, label: "SEO", href: "/seo" },
  { icon: Banknote, label: "Settlements", href: "/settlements" },
  { icon: Ticket, label: "Tickets", href: "/tickets" },
  { icon: UserCog, label: "Admins", href: "/admins" },
  { icon: Bell, label: "Notifications", href: "/notifications" },
  { icon: Gift, label: "Referrals", href: "/referrals" },
  { icon: MessageSquare, label: "Custom Orders", href: "/custom-orders" },
];

export function AdminSidebar() {
  const pathname = usePathname();
  const { user, logout } = useAdminAuth();
  const { capabilities } = useAdminPermissions();
  const router = useRouter();
  const [open, setOpen] = useState(true);

  // Only what this admin can actually open. Offering a link that leads to
  // "Access Denied" is worse than not offering it.
  const visibleNav = NAV.filter(({ href }) => {
    const area = areaForPath(href);
    return area !== null && canAccessArea(capabilities, area);
  });

  return (
    <aside className={cn("fixed top-0 left-0 h-full z-40 flex flex-col glass border-r border-white/30 dark:border-white/10 transition-all duration-300", open ? "w-64" : "w-20")} aria-label="Admin navigation">
      <div className="h-16 flex items-center justify-between px-4 border-b border-white/20 flex-shrink-0">
        <Link href="/dashboard" className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 rounded-xl bg-primary flex items-center justify-center flex-shrink-0 shadow-sm">
            <Shield className="h-4 w-4 text-white" strokeWidth={2.5} />
          </div>
          <AnimatePresence>
            {open && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="min-w-0">
                <div className="font-semibold text-sm text-foreground">Admin Panel</div>
                <div className="text-xs text-muted-foreground">PharmaBag</div>
              </motion.div>
            )}
          </AnimatePresence>
        </Link>
        <button onClick={() => setOpen(!open)} className="h-7 w-7 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-accent/60 transition-colors flex-shrink-0 fr" aria-label={open ? "Collapse" : "Expand"}>
          <motion.div animate={{ rotate: open ? 0 : 180 }} transition={{ duration: 0.2 }}><ChevronLeft className="h-4 w-4" /></motion.div>
        </button>
      </div>

      <nav className="flex-1 py-4 px-2 space-y-1 overflow-y-auto no-sb">
        {visibleNav.map(({ icon: Icon, label, href }) => {
          const active = pathname === href || (href !== "/dashboard" && pathname.startsWith(href));
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined}
              className={cn("flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all fr relative overflow-hidden",
                active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground hover:bg-accent/60")}>
              {active && <motion.div layoutId="admin-active" className="absolute inset-0 bg-primary/10 rounded-xl" transition={{ duration: 0.2 }} />}
              <Icon className={cn("h-4 w-4 flex-shrink-0 relative z-10", active && "text-primary")} aria-hidden />
              <AnimatePresence>
                {open && <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="whitespace-nowrap relative z-10">{label}</motion.span>}
              </AnimatePresence>
            </Link>
          );
        })}
      </nav>

      <div className="p-2 border-t border-white/20">
        {user && open && (
          <div className="px-3 py-2 mb-1">
            <div className="text-sm font-medium text-foreground truncate">{user.name}</div>
            <div className="text-xs text-muted-foreground">Super Admin</div>
          </div>
        )}
        <button onClick={() => { logout(); router.push("/auth"); }}
          className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium w-full text-muted-foreground hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-all fr">
          <LogOut className="h-4 w-4 flex-shrink-0" aria-hidden />
          <AnimatePresence>{open && <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>Logout</motion.span>}</AnimatePresence>
        </button>
      </div>
    </aside>
  );
}
