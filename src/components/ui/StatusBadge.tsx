import { CheckCircle2, Clock, ExternalLink, ShieldAlert, AlertTriangle } from 'lucide-react';
import type { AvailabilityStatus, PublishStatus } from '../../types';

export function AvailabilityBadge({ status, compact = false }: { status: AvailabilityStatus; compact?: boolean }) {
  const map: Record<AvailabilityStatus, { label: string; short: string; cls: string; icon: typeof Clock }> = {
    VERIFIED_LIVE: {
      label: 'Verified Live · Embed Ready',
      short: 'Live',
      cls: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
      icon: CheckCircle2,
    },
    FRAME_BLOCKED_EXTERNAL_ONLY: {
      label: 'External Launch Only',
      short: 'External',
      cls: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
      icon: ExternalLink,
    },
    PENDING_VERIFICATION: {
      label: 'Awaiting Verification',
      short: 'Unverified',
      cls: 'border-violet-500/40 bg-violet-500/15 text-violet-300',
      icon: ShieldAlert,
    },
    PENDING_URL: {
      label: 'URL Not Configured',
      short: 'URL Pending',
      cls: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
      icon: Clock,
    },
    UNREACHABLE: {
      label: 'Unreachable URL',
      short: 'Offline',
      cls: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
      icon: AlertTriangle,
    },
  };
  const cfg = map[status] || map.PENDING_URL;
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${cfg.cls}`}>
      <Icon className="h-3 w-3 shrink-0" />
      {compact ? cfg.short : cfg.label}
    </span>
  );
}

export function PublishStatusBadge({ status }: { status: PublishStatus }) {
  const styles: Record<PublishStatus, string> = {
    PUBLISHED: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
    DRAFT: 'border-slate-500/40 bg-slate-500/15 text-slate-300',
    UNPUBLISHED: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    ARCHIVED: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${styles[status]}`}>
      {status}
    </span>
  );
}
