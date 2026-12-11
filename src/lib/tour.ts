import { BarChart3, Building2, CalendarDays, ClipboardList, FileSpreadsheet, ListChecks, PartyPopper, PhoneCall, Settings, Sparkles, Table2, UserSearch, Users, type LucideIcon } from "lucide-react";
import type { UserRole } from "@/types/sales";

/**
 * The first-login tour. A step with a `target` highlights the element carrying `data-tour="<target>"`; one without
 * is a centred message. A step with a `path` first takes the person to that page. Targets are looked up when the
 * step is shown, and a step whose target never appears (a different layout, say) is skipped rather than shown blank.
 *
 * Each role gets its own tour: only the things that person can actually do and see are explained.
 */
export interface TourStep {
  id: string;
  icon: LucideIcon;
  title: string;
  body: string;
  /** Optional name/description list, for explaining several fields in one step. */
  fields?: ReadonlyArray<{ name: string; text: string }>;
  /** Closing line shown after the field list. */
  note?: string;
  /** `data-tour` value of the element to highlight. */
  target?: string;
  /** Page to be on for this step. */
  path?: string;
}

const CALLING = "/calling";
const LEAD = "/lead-generation";

// The owner files no reports, so the steps about the two report sheets are left out of its tour.
const REPORT_STEPS = new Set(["nav-calling", "report-date", "calling-numbers", "my-reports", "nav-lead", "lead-numbers"]);

export function tourSteps(role: UserRole, name: string, owner = false): TourStep[] {
  const steps = allSteps(role, name);
  if (!owner) return steps;
  return steps
    .filter((step) => !REPORT_STEPS.has(step.id))
    .map((step) =>
      step.id === "welcome"
        ? { ...step, body: "A quick tour of what you can do here: see your whole team's numbers and manage who has access. You can skip it at any time, and you can replay it from Settings." }
        : step.id === "done"
          ? { ...step, body: "That's everything. Check the Dashboard to see how the team is doing, and use Users to bring in new people." }
          : step,
    );
}

function allSteps(role: UserRole, name: string): TourStep[] {
  const first = name.trim().split(/\s+/)[0] || "there";
  const admin = role === "admin";
  // Admins and team leaders look after the people on their floors; employees only file their own reports.
  const manager = role !== "employee";

  // What happens after submitting differs: admins can correct any report on any date.
  const afterSubmit = admin
    ? "Press Submit report when you're done. As an admin you can edit your own reports on any date, and anyone's from All Reports."
    : "Press Submit report when you're done. You can edit your own reports any time: pick the report's date and press Update report.";

  return [
    {
      id: "welcome",
      icon: Sparkles,
      title: `Welcome, ${first}`,
      body: manager
        ? "A quick tour of what you can do here: see the numbers of the floors you look after, manage who has access, and file daily reports for yourself and your team. It takes about two minutes, you can skip it at any time, and you can replay it from Settings."
        : "A quick tour of the Sales Desk: how to file your daily reports and where to find your numbers. It takes about a minute, you can skip it at any time, and you can replay it from Settings.",
    },

    // The parts of the app employees don't have.
    ...(manager
      ? ([
          {
            id: "nav-dashboard",
      icon: BarChart3,
            target: "nav-dashboard",
            title: "Dashboard",
            body: "Your floors' numbers at a glance: totals, trends over time, how each person compares, and who still hasn't submitted today.",
          },
          {
            // Only exists for someone with more than one floor; for everyone else the step is skipped.
            id: "floor-filter",
            icon: Building2,
            path: "/dashboard",
            target: "floor-filter",
            title: "Switch floors",
            body: "You are on more than one floor, so you can look at one floor at a time here. Leave it on all floors to compare them: the By floor card lists each floor's totals, and clicking a floor filters the whole dashboard to it. The same Floor filter is on the reports page, where each person's floor is shown under their name.",
          },
          {
            id: "nav-reports",
      icon: ClipboardList,
            target: "nav-reports",
            title: admin ? "All Reports" : "Floor Reports",
            body: admin
              ? "Everyone's reports on your floors by day, week or month. Use the pencil on any daily entry to correct or delete it, from any date."
              : "Your floors' reports by day, week or month.",
          },
          {
            id: "nav-users",
      icon: Users,
            target: "nav-users",
            title: admin ? "Users" : "Team",
            body: admin
              ? "Invite admins, team leaders and employees by email. Everyone needs at least one floor (you can pick several), and an admin can be given all floors. They choose a password and confirm a code before they can sign in. You can also edit, move floors, disable or delete accounts here."
              : "Invite employees onto your floors by email. Everyone needs at least one of your floors (you can pick several). They choose a password and confirm a code before they can sign in. You can also edit, move floors, disable or delete their accounts here.",
          },
          ...(!admin
            ? ([
                {
                  id: "my-floors",
                  icon: Building2,
                  title: "Your floors",
                  body: "A floor is one of the company's offices (a state). As a team leader you see, and manage, only the employees and team leaders on the floors you are assigned to, and the dashboard and reports only count them. An admin assigns and changes your floors.",
                },
              ] satisfies TourStep[])
            : []),
          ...(admin
            ? ([
                {
                  id: "nav-floors",
                  icon: Building2,
                  target: "nav-floors",
                  title: "Floors",
                  body: "Floors are your offices (states). Add or rename them here, and delete one once nobody is on it. Everyone belongs to at least one floor, and admins and team leaders only see the floors they are on, unless an admin has all floors. A floor you add is put on you automatically.",
                },
                {
                  id: "nav-data",
                  icon: FileSpreadsheet,
                  target: "nav-data",
                  title: "Data",
                  body: "Export your floors, people and reports as an Excel workbook (it only holds what you can see on your floors), or import a workbook exported from here: nothing changes until you confirm. Admins with all floors can also schedule an emailed copy to the admins.",
                },
              ] satisfies TourStep[])
            : []),
        ] satisfies TourStep[])
      : []),

    {
      id: "nav-calling",
      icon: PhoneCall,
      target: "nav-calling",
      title: "Calling Report",
      body: manager ? "File your own daily calling numbers here, or pick someone from \"Filing for\" to file for them. Lead generation has its own page just below it." : "This is where you file your daily calling numbers. Lead generation has its own page just below it.",
    },
    {
      id: "report-date",
      icon: CalendarDays,
      path: CALLING,
      target: "report-date",
      title: "Report date",
      body: "It starts on today. If you missed a day you can file it by picking that date, but never a date in the future. Each report can only be filed once per day.",
    },
    {
      id: "calling-numbers",
      icon: ListChecks,
      path: CALLING,
      target: "today-numbers",
      title: "Today's numbers",
      body: "Fill in your day here, using the same columns as the team sheet:",
      fields: [
        { name: "No. of calls", text: "every call you dialled, answered or not" },
        { name: "Total VM", text: "calls that went to voicemail" },
        { name: "Total connected", text: "calls where you spoke to someone" },
        { name: "Closing for today", text: "deals you closed today" },
        { name: "Tomorrow prospect", text: "people you'll follow up with tomorrow" },
        { name: "Total collection", text: "money you collected today" },
        { name: "Pending payments", text: "money still owed to you, for example when a candidate has paid only half" },
      ],
      note: afterSubmit,
    },
    {
      id: "my-reports",
      icon: Table2,
      path: CALLING,
      target: "my-reports",
      title: "My reports",
      body: "Everything you've filed. Switch to Weekly or Monthly and your daily reports add up automatically.",
    },
    {
      id: "nav-lead",
      icon: UserSearch,
      target: "nav-lead-generation",
      title: "Lead Generation",
      body: "A separate daily report for lead-generation work. It works the same way, with different fields.",
    },
    {
      id: "lead-numbers",
      icon: ListChecks,
      path: LEAD,
      target: "today-numbers",
      title: "Today's numbers",
      body: "The lead generation columns:",
      fields: [
        { name: "No. of credits used", text: "search or contact credits you spent today" },
        { name: "Leads from LinkedIn", text: "new leads found through LinkedIn" },
        { name: "Leads from Recruiter", text: "new leads found through Recruiter" },
        { name: "Total generation", text: "fills in as LinkedIn + Recruiter. Type your own number if it includes other sources; the link under it brings the sum back" },
        { name: "No. of closing", text: "deals closed from your leads" },
        { name: "Tomorrow prospect", text: "leads you'll follow up with tomorrow" },
      ],
    },
    {
      id: "settings",
      icon: Settings,
      target: "settings",
      title: "Settings",
      body: "Choose a dark or light theme, set your own colours and pick a background image. Your choices follow you to any device, and you can replay this tour from here.",
    },
    {
      id: "done",
      icon: PartyPopper,
      title: "You're all set",
      body: manager
        ? "That's everything. Check the Dashboard to see how your floors are doing, and use the Users page to bring in new people."
        : "That's everything. Fill in your numbers at the end of each day, and use Settings to make the Sales Desk your own.",
    },
  ];
}
