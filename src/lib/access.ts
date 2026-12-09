import { BarChart3, ClipboardList, PhoneCall, UserSearch, Users, type LucideIcon } from "lucide-react";
import type { Session, UserRole } from "@/types/sales";

export interface NavItem {
  href: string;
  label: string;
  hint: string;
  icon: LucideIcon;
}

export const NAV_BY_ROLE: Record<UserRole, readonly NavItem[]> = {
  employee: [
    { href: "/calling", label: "Calling Report", hint: "Calls, VM, collections", icon: PhoneCall },
    { href: "/lead-generation", label: "Lead Generation", hint: "Credits & leads", icon: UserSearch },
  ],
  admin: [
    { href: "/dashboard", label: "Dashboard", hint: "Numbers & graphs", icon: BarChart3 },
    { href: "/reports", label: "All Reports", hint: "Daily · weekly · monthly", icon: ClipboardList },
    { href: "/calling", label: "Calling Report", hint: "File your own", icon: PhoneCall },
    { href: "/lead-generation", label: "Lead Generation", hint: "File your own", icon: UserSearch },
    { href: "/users", label: "Users", hint: "Invite, edit, remove", icon: Users },
  ],
};

export const homeFor = (session: Session): string => NAV_BY_ROLE[session.role][0].href;

/** Pages every signed-in person has, outside the role-specific navigation. */
const SHARED_PAGES = ["/settings"];

export const canAccess = (session: Session, pathname: string): boolean =>
  SHARED_PAGES.includes(pathname) || NAV_BY_ROLE[session.role].some((item) => item.href === pathname);
