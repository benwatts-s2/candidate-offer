import type { CaseStatus } from '@offer/schema';

export const STATUS_LABEL: Record<CaseStatus, string> = {
  created: 'Created',
  opened: 'Opened',
  offer_added: 'Offer added',
  scenarios_viewed: 'Scenarios viewed',
  shared: 'Shared',
};
const STYLE: Record<CaseStatus, string> = {
  created: 'bg-slate-100 text-slate-700',
  opened: 'bg-sky-100 text-sky-800',
  offer_added: 'bg-violet-100 text-violet-800',
  scenarios_viewed: 'bg-teal-100 text-teal-800',
  shared: 'bg-emerald-100 text-emerald-800',
};

export function StatusChip({ status }: { status: CaseStatus }) {
  return <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${STYLE[status]}`}>{STATUS_LABEL[status]}</span>;
}
