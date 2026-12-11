import { addDays, isWeekend } from "@/lib/dates";
import { EMPLOYEE_COLORS, employeeIdFor, initialsFor } from "@/lib/employees";
import type { CallingMetrics, Employee, LeadGenMetrics, ReportKind, Report } from "@/types/sales";

/**
 * Demo data for `npm run db:seed`. The app itself no longer imports this file:
 * everything it shows comes from MongoDB through the API.
 */

/** Demo history ends on the day the seed runs. */
const DEMO_TODAY = new Date().toISOString().slice(0, 10);

function employee(name: string, focus: ReportKind, index: number): Employee {
  return {
    id: employeeIdFor(name),
    name,
    initials: initialsFor(name),
    color: EMPLOYEE_COLORS[index % EMPLOYEE_COLORS.length],
    role: "employee",
    // The seed script puts them on a demo floor.
    allFloors: false,
    floorIds: [],
    focus,
    active: true,
  };
}

// Names come from the two team sheets.
const CALLERS = ["Vikram", "MRA", "Lekisha", "Dhir", "Mahir", "Kaif", "Namrata", "Rohinee", "Tushar", "Vishal", "Om", "Sakshi", "Minaz", "Sajjan"];
const LEAD_GENS = ["Adoreen", "Vatsaly", "Md Sakib", "Temsurenba", "Prasad", "Sagar", "Saurabh", "Suraj"];

export const MOCK_EMPLOYEES: readonly Employee[] = [
  ...CALLERS.map((n, i) => employee(n, "calling", i)),
  ...LEAD_GENS.map((n, i) => employee(n, "lead_generation", i + 3)),
];

// --------------------------------------------------------------------------
// Deterministic seed data (same on server render and in the browser).
// --------------------------------------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function stochasticRound(rng: () => number, value: number): number {
  const floor = Math.floor(value);
  return floor + (rng() < value - floor ? 1 : 0);
}

const jitter = (rng: () => number, spread: number) => 1 - spread + rng() * spread * 2;

interface CallerProfile {
  calls: number;
  vmRate: number;
  connectRate: number;
  collectProb: number;
}

const CALLER_PROFILES: Record<string, CallerProfile> = {
  Vikram: { calls: 36, vmRate: 0.57, connectRate: 0.43, collectProb: 0.1 },
  MRA: { calls: 41, vmRate: 0.56, connectRate: 0.44, collectProb: 0.2 },
  Lekisha: { calls: 62, vmRate: 0.68, connectRate: 0.3, collectProb: 0.04 },
  Dhir: { calls: 40, vmRate: 0.35, connectRate: 0.38, collectProb: 0.05 },
  Mahir: { calls: 40, vmRate: 0.78, connectRate: 0.22, collectProb: 0.05 },
  Kaif: { calls: 26, vmRate: 0.35, connectRate: 0.62, collectProb: 0.05 },
  Namrata: { calls: 44, vmRate: 0.66, connectRate: 0.34, collectProb: 0.18 },
  Rohinee: { calls: 25, vmRate: 0.52, connectRate: 0.48, collectProb: 0.15 },
  Tushar: { calls: 55, vmRate: 0.65, connectRate: 0.35, collectProb: 0.06 },
  Vishal: { calls: 51, vmRate: 0.7, connectRate: 0.3, collectProb: 0.06 },
  Om: { calls: 68, vmRate: 0.8, connectRate: 0.2, collectProb: 0.04 },
  Sakshi: { calls: 140, vmRate: 0.87, connectRate: 0.13, collectProb: 0.03 },
  Minaz: { calls: 40, vmRate: 0.65, connectRate: 0.35, collectProb: 0.05 },
  Sajjan: { calls: 30, vmRate: 0.83, connectRate: 0.17, collectProb: 0.03 },
};

const COLLECTIONS = [150, 200, 248, 300, 350, 500, 600, 750];

interface LeadProfile {
  credits: number;
  linkedin: number;
  recruiter: number;
}

const LEAD_PROFILES: Record<string, LeadProfile> = {
  Adoreen: { credits: 34, linkedin: 0.5, recruiter: 3.2 },
  Vatsaly: { credits: 30, linkedin: 0.45, recruiter: 5 },
  "Md Sakib": { credits: 31, linkedin: 0.2, recruiter: 5 },
  Temsurenba: { credits: 30, linkedin: 0.1, recruiter: 3 },
  Prasad: { credits: 29, linkedin: 0.4, recruiter: 4 },
  Sagar: { credits: 17, linkedin: 0.4, recruiter: 2 },
  Saurabh: { credits: 28, linkedin: 0.1, recruiter: 2.5 },
  Suraj: { credits: 28, linkedin: 0.1, recruiter: 3.5 },
};

/** Weekdays only, oldest first, ending at (and including) `end`. */
function weekdaysBack(end: string, count: number): string[] {
  const out: string[] = [];
  for (let d = end; out.length < count; d = addDays(d, -1)) {
    if (!isWeekend(d)) out.unshift(d);
  }
  return out;
}

const PENDING_TODAY = new Set(["Dhir", "Kaif", "Minaz", "Sagar", "Suraj"]);
const HISTORY_WEEKDAYS = 60;

function submittedAt(rng: () => number, date: string): string {
  const hour = String(16 + Math.floor(rng() * 3)).padStart(2, "0");
  const minute = String(Math.floor(rng() * 60)).padStart(2, "0");
  return `${date}T${hour}:${minute}:00.000Z`;
}

function generateReports(): Report[] {
  const dates = weekdaysBack(DEMO_TODAY, HISTORY_WEEKDAYS);
  const reports: Report[] = [];

  MOCK_EMPLOYEES.forEach((emp, index) => {
    const rng = mulberry32(4_243 + index * 7_919);

    dates.forEach((date, dayIndex) => {
      const isToday = date === DEMO_TODAY;
      if (isToday && PENDING_TODAY.has(emp.name)) return;
      if (!isToday && rng() < 0.04) return; // day off / missed report

      const growth = 1 + 0.004 * Math.floor(dayIndex / 5);
      const base = { employeeId: emp.id, date, submittedAt: submittedAt(rng, date), updatedAt: null, updatedBy: null };

      if (emp.focus === "calling") {
        const p = CALLER_PROFILES[emp.name];
        const calls = Math.max(8, Math.round(p.calls * growth * jitter(rng, 0.2)));
        const voicemails = Math.min(calls, Math.round(calls * p.vmRate * jitter(rng, 0.12)));
        const connected = Math.min(calls - voicemails, Math.round(calls * p.connectRate * jitter(rng, 0.2)));
        const metrics: CallingMetrics = {
          calls,
          voicemails,
          connected,
          closingToday: stochasticRound(rng, connected * 0.07),
          tomorrowProspects: Math.min(4, stochasticRound(rng, connected * 0.1 + rng())),
          collection: rng() < p.collectProb ? COLLECTIONS[Math.floor(rng() * COLLECTIONS.length)] : 0,
          pendingPayments: 0,
        };
        reports.push({ ...base, id: `calling-${date}-${emp.id}`, kind: "calling", metrics });
      } else {
        const p = LEAD_PROFILES[emp.name];
        const linkedinLeads = stochasticRound(rng, p.linkedin * jitter(rng, 0.6));
        const recruiterLeads = stochasticRound(rng, p.recruiter * jitter(rng, 0.45));
        const metrics: LeadGenMetrics = {
          creditsUsed: Math.max(6, Math.round(p.credits * jitter(rng, 0.15))),
          linkedinLeads,
          recruiterLeads,
          totalGeneration: linkedinLeads + recruiterLeads,
          closings: stochasticRound(rng, (linkedinLeads + recruiterLeads) * 0.12),
          tomorrowProspects: Math.min(4, stochasticRound(rng, (linkedinLeads + recruiterLeads) * 0.35)),
        };
        reports.push({ ...base, id: `lead_generation-${date}-${emp.id}`, kind: "lead_generation", metrics });
      }
    });
  });

  return reports.sort((a, b) => (a.date === b.date ? a.employeeId.localeCompare(b.employeeId) : b.date.localeCompare(a.date)));
}

export const MOCK_REPORTS: readonly Report[] = generateReports();
