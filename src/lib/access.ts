import { BarChart3, Building2, ClipboardList, FileSpreadsheet, PhoneCall, UserSearch, Users, type LucideIcon } from "lucide-react";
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
    { href: "/calling", label: "Calling Report", hint: "File for yourself or your team", icon: PhoneCall },
    { href: "/lead-generation", label: "Lead Generation", hint: "File for yourself or your team", icon: UserSearch },
    { href: "/users", label: "Users", hint: "Invite, edit, remove", icon: Users },
    { href: "/floors", label: "Floors", hint: "Add, rename, remove", icon: Building2 },
    { href: "/data", label: "Data", hint: "Import & export (Excel)", icon: FileSpreadsheet },
  ],
  "team-leader": [
    { href: "/dashboard", label: "Dashboard", hint: "Your floors' numbers", icon: BarChart3 },
    { href: "/reports", label: "Floor Reports", hint: "Daily · weekly · monthly", icon: ClipboardList },
    { href: "/calling", label: "Calling Report", hint: "File for yourself or your team", icon: PhoneCall },
    { href: "/lead-generation", label: "Lead Generation", hint: "File for yourself or your team", icon: UserSearch },
    { href: "/users", label: "Team", hint: "Invite, edit, remove", icon: Users },
  ],
};

/** The owner is an admin who doesn't file reports, so it gets the admin pages without the two report sheets. */
const REPORT_PAGES = new Set(["/calling", "/lead-generation"]);

export const navFor = (session: Session): readonly NavItem[] =>
  session.owner ? NAV_BY_ROLE.admin.filter((item) => !REPORT_PAGES.has(item.href)) : NAV_BY_ROLE[session.role];

export const homeFor = (session: Session): string => navFor(session)[0].href;

/** Pages every signed-in person has, outside the role-specific navigation. */
const SHARED_PAGES = ["/settings"];

export const canAccess = (session: Session, pathname: string): boolean =>
  SHARED_PAGES.includes(pathname) || navFor(session).some((item) => item.href === pathname);
