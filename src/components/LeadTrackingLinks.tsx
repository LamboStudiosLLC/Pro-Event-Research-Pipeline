import React, { useMemo, useState } from 'react';
import { Copy, Check, ExternalLink } from 'lucide-react';
import { cn } from '@/src/lib/utils';
import { TRACKING_SITES, leadTag, trackingUrl } from '@/src/lib/trackingLinks';

// Per-lead outreach links, shown in a lead's Details popup on Track Leads.
// One row per site (Druid, ClipTrade): pick a page, then copy its link. Every
// link is tagged with the rep (utm_content) and the lead (utm_term) so the
// Website Traffic report and the lead's activity can tell which lead clicked.

export const CopyButton: React.FC<{ text: string; title: string; label?: boolean }> = ({ text, title, label = true }) => {
  const [copied, setCopied] = useState(false);
  const copy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked: the value is visible, so it can be copied by hand.
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      title={title}
      className={cn(
        'shrink-0 flex items-center gap-1 rounded border font-bold uppercase tracking-wider transition-all cursor-pointer',
        label ? 'px-1.5 py-0.5 text-[8.5px]' : 'p-1',
        copied
          ? 'bg-green-500/20 text-green-400 border-green-500/30'
          : 'bg-primary/10 text-primary border-primary/25 hover:bg-primary/25'
      )}
    >
      {copied ? <Check className="h-2.5 w-2.5" /> : <Copy className="h-2.5 w-2.5" />}
      {label && (copied ? 'Copied' : 'Copy')}
    </button>
  );
};

const SiteRow: React.FC<{ siteIndex: number; rep: string; lead: string }> = ({ siteIndex, rep, lead }) => {
  const site = TRACKING_SITES[siteIndex];
  const [pageIndex, setPageIndex] = useState(0);
  const page = site.pages[pageIndex];
  const url = trackingUrl(page.url, rep, lead);
  return (
    <div className="flex items-center gap-2 p-2 rounded-lg bg-white/[0.02] border border-white/5">
      <span className="w-28 shrink-0 text-[10px] font-semibold text-slate-200">{site.name}</span>
      <select
        value={pageIndex}
        onChange={e => setPageIndex(Number(e.target.value))}
        className="flex-1 min-w-0 bg-zinc-900 border border-white/15 rounded px-2 py-1 text-[10px] text-slate-200 focus:outline-none focus:border-primary/40 cursor-pointer"
      >
        {site.pages.map((p, i) => (
          <option key={p.url} value={i} className="bg-[#030712]">{p.label}</option>
        ))}
      </select>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        title={url}
        className="p-1 rounded border border-white/10 text-slate-400 hover:text-white hover:bg-white/5"
      >
        <ExternalLink className="h-2.5 w-2.5" />
      </a>
      <CopyButton text={url} title={`Copy the ${site.name} ${page.label} link for this lead`} />
    </div>
  );
};

const LeadTrackingLinks: React.FC<{ leadName: string; rep: string }> = ({ leadName, rep }) => {
  const lead = useMemo(() => leadTag(leadName), [leadName]);

  if (!rep || !lead) {
    return (
      <p className="text-[10px] text-slate-500 italic">
        {rep ? 'Add a lead name to get tracking links.' : 'Add a display name in Account Settings to get tracking links for this lead.'}
      </p>
    );
  }

  return (
    <div className="space-y-1.5 select-text">
      {TRACKING_SITES.map((site, i) => (
        <SiteRow key={site.name} siteIndex={i} rep={rep} lead={lead} />
      ))}
      <p className="text-[9px] text-slate-500 leading-snug">
        Tagged for you (utm_content={rep}) and this lead (utm_term={lead}). Paste them as they are; editing the part after the "?" breaks the tracking.
      </p>
    </div>
  );
};

export default LeadTrackingLinks;
