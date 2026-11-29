/* Navigation by job (docs/design/ux-redesign-phase1.md, "Information architecture"). Each role sees its own work
   first; every other page stays one tap away under "Other areas", so no capability is hidden by the redesign.
   Routes are unchanged. Labels follow the job, not the backend module. */
import type { DashboardSummary, Role } from '../api/types'

export type NavIcon = 'home' | 'layers' | 'scan' | 'shield' | 'package' | 'truck' | 'phone' | 'network' | 'siren' | 'activity' | 'file' | 'list'
export interface NavItem { to: string; label: string; icon: NavIcon; badge?: (s?: DashboardSummary) => number | undefined }

const PAGES: Record<string, NavItem> = {
  overview: { to: '/', label: 'Overview', icon: 'home' },   // becomes the role's "Today" in Batch 8
  materials: { to: '/lots', label: 'Materials', icon: 'layers' },
  inspect: { to: '/inspect', label: 'Inspection', icon: 'scan' },
  containment: { to: '/containment', label: '4M containment', icon: 'shield', badge: s => s?.active_containments || undefined },
  packing: { to: '/packing', label: 'Packing', icon: 'package', badge: s => s?.held_packages || undefined },
  dispatch: { to: '/dispatch', label: 'Dock & trucks', icon: 'truck' },
  scanner: { to: '/scanner', label: 'Phone scanner', icon: 'phone' },
  trace: { to: '/trace', label: 'Trace & recall', icon: 'network' },
  recalls: { to: '/recalls', label: 'Recalls & tasks', icon: 'siren', badge: s => s?.open_tasks || undefined },
  spc: { to: '/spc', label: 'Drift monitor', icon: 'activity', badge: s => s?.open_alerts || undefined },
  reports: { to: '/reports', label: '8D reports', icon: 'file' },
  audit: { to: '/audit', label: 'Audit record', icon: 'list' },
}
export const ALL_PAGES: NavItem[] = Object.values(PAGES)

const p = (...keys: (keyof typeof PAGES)[]) => keys.map(k => PAGES[k])
// Relabels where the job is clearer than the page name.
const as = (item: NavItem, label: string): NavItem => ({ ...item, label })

const PRIMARY: Record<Role, NavItem[]> = {
  operator: [PAGES.overview, as(PAGES.inspect, 'Inspect'), as(PAGES.packing, 'Pack'), as(PAGES.materials, 'Find a part')],
  dispatcher: [PAGES.overview, PAGES.dispatch, PAGES.scanner, as(PAGES.recalls, 'Tasks'), as(PAGES.materials, 'Find a part')],
  quality_engineer: [PAGES.overview, as(PAGES.inspect, 'Inspection & holds'), ...p('containment', 'spc', 'trace', 'reports', 'materials')],
  quality_manager: [PAGES.overview, ...p('containment', 'trace', 'recalls', 'spc', 'reports', 'materials', 'audit')],
  admin: [PAGES.overview, ...p('materials', 'audit')],
}
const ORDER: Role[] = ['operator', 'dispatcher', 'quality_engineer', 'quality_manager', 'admin']

/** Primary items for the person's roles (in role order, no duplicates) and everything else under "Other areas". */
export function navFor(roles: Role[]): { primary: NavItem[]; more: NavItem[] } {
  const primary: NavItem[] = []
  for (const r of ORDER) if (roles.includes(r)) for (const it of PRIMARY[r]) if (!primary.some(x => x.to === it.to)) primary.push(it)
  if (!primary.length) primary.push(PAGES.overview)
  return { primary, more: ALL_PAGES.filter(x => !primary.some(y => y.to === x.to)) }
}

/** Whether a nav item is the current page ('/' only matches exactly; /lots matches /lots/:id). */
export const isActive = (to: string, path: string) => to === '/' ? path === '/' : path === to || path.startsWith(to + '/')
