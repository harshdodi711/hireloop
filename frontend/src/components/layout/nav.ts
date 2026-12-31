import {
  Activity,
  Briefcase,
  FlaskConical,
  Gauge,
  House,
  MessagesSquare,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Words people may search for instead of the label. */
  also?: string;
}

/** The hiring work: the four places people use every day. */
export const NAV: NavItem[] = [
  { href: "/", label: "Home", icon: House, also: "dashboard approvals decisions waiting" },
  { href: "/jobs", label: "Jobs", icon: Briefcase, also: "roles positions" },
  { href: "/candidates", label: "Candidates", icon: Users, also: "people resumes pool" },
  { href: "/interviews", label: "Interviews", icon: MessagesSquare, also: "questions" },
];

/** Whether the AI can be trusted and what it costs. For whoever runs HireLoop, so folded away. */
export const REPORTS: NavItem[] = [
  { href: "/evaluations", label: "Evaluations", icon: FlaskConical, also: "insights quality tests model" },
  { href: "/usage", label: "Usage and cost", icon: Gauge, also: "tokens spend insights" },
  { href: "/activity", label: "Activity log", icon: Activity, also: "audit history" },
];

export const ALL_PAGES = [...NAV, ...REPORTS];

export const isActive = (href: string, path: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));
