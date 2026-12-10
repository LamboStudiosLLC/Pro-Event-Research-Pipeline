import React, { useMemo, useState } from 'react';
import { Link2, Copy, Check } from 'lucide-react';
import { useFirebase } from './FirebaseProvider';
import { cn } from '@/src/lib/utils';

// Premade outreach links. The utm tags must match what the Website Traffic tab
// reads: utm_campaign=sales-outreach marks outreach, utm_content is the rep.
const OUTREACH_CAMPAIGN = 'sales-outreach';

const SITES = [
  {
    name: 'Druid Productions',
    pages: [
      { label: 'Homepage', url: 'https://druid-productions.com/' },
      { label: 'Portfolio', url: 'https://druid-productions.com/portfolio' },
      { label: 'Services', url: 'https://druid-productions.com/services' },
      { label: 'Trade shows', url: 'https://druid-productions.com/trade-shows' },
      { label: 'Corporate events', url: 'https://druid-productions.com/corporate-events' },
      { label: 'Cities', url: 'https://druid-productions.com/cities' },
      { label: 'About', url: 'https://druid-productions.com/about' },
      { label: 'Contact', url: 'https://druid-productions.com/contact' },
    ],
  },
  {
    name: 'ClipTrade',
    pages: [
      { label: 'Homepage', url: 'https://www.cliptrade.io/landing' },
      { label: 'About', url: 'https://www.cliptrade.io/about' },
      { label: 'About (organizers)', url: 'https://www.cliptrade.io/about/organizers' },
      { label: 'About (exhibitors)', url: 'https://www.cliptrade.io/about/exhibitors' },
      { label: 'Pricing (show organizers)', url: 'https://www.cliptrade.io/pricing' },
      { label: 'Pricing (exhibitors)', url: 'https://www.cliptrade.io/pricing-exhibitors' },
      { label: 'Pitch deck', url: 'https://www.cliptrade.io/pitchdeck' },
    ],
  },
];

/** "Ben Merlotti" → "benmerlotti". Falls back to username, then the email's local part. */
export function repTag(profile: { displayName?: string; username?: string; email?: string } | null): string {
  const raw = profile?.displayName || profile?.username || profile?.email?.split('@')[0] || '';
  const base = raw.includes('@') ? raw.split('@')[0] : raw;
  return base
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function trackingUrl(pageUrl: string, rep: string) {
  const url = new URL(pageUrl);
  url.searchParams.set('utm_source', 'email');
  url.searchParams.set('utm_medium', 'email');
  url.searchParams.set('utm_campaign', OUTREACH_CAMPAIGN);
  url.searchParams.set('utm_content', rep);
  return url.toString();
}

const SiteCard: React.FC<{ site: (typeof SITES)[number]; rep: string }> = ({ site, rep }) => {
  const [pageIdx, setPageIdx] = useState(0);
  const [copied, setCopied] = useState(false);
  const url = trackingUrl(site.pages[pageIdx].url, rep);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked: the URL is selectable text, so the rep can copy it by hand.
    }
  };

  return (
    <div className="glass rounded-2xl border border-white/10 p-5 space-y-4">
      <div className="flex items-center justify-between gap-4">
        <h3 className="text-base font-semibold text-white">{site.name}</h3>
        <select
          value={pageIdx}
          onChange={e => setPageIdx(Number(e.target.value))}
          className="bg-zinc-900/80 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-slate-200 cursor-pointer focus:outline-none focus:ring-1 focus:ring-primary/50"
        >
          {site.pages.map((p, i) => (
            <option key={p.url} value={i}>{p.label}</option>
          ))}
        </select>
      </div>
      <div className="flex items-stretch gap-2">
        <code className="flex-1 min-w-0 break-all rounded-lg bg-black/30 border border-white/5 px-3 py-2 text-xs text-slate-300 select-all">
          {url}
        </code>
        <button
          type="button"
          onClick={copy}
          className={cn(
            'shrink-0 flex items-center gap-1.5 px-3 rounded-lg border text-xs font-semibold transition-all cursor-pointer',
            copied
              ? 'bg-green-500/20 text-green-400 border-green-500/30'
              : 'bg-primary/20 text-primary border-primary/30 hover:bg-primary/30'
          )}
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  );
};

const TrackingLinksMode: React.FC = () => {
  const { profile } = useFirebase();
  const rep = useMemo(() => repTag(profile), [profile]);

  return (
    <div className="space-y-6 select-text max-w-3xl">
      <div>
        <h2 className="text-xl font-semibold text-white flex items-center gap-2">
          <Link2 className="h-5 w-5 text-primary" />Tracking Links
        </h2>
        <p className="text-sm text-slate-400 mt-0.5">
          Use these links in your outreach emails so visits and leads are credited to you on the Website Traffic report.
        </p>
      </div>

      {rep ? (
        <>
          {SITES.map(site => <SiteCard key={site.name} site={site} rep={rep} />)}
          <p className="text-xs text-slate-500">
            Your links are tagged <code className="text-slate-300">utm_content={rep}</code>, from the name on your account.
            Use the links as they are; editing the part after the "?" breaks the tracking.
          </p>
        </>
      ) : (
        <p className="text-sm text-slate-500">Add a display name in Account Settings to get your tracking links.</p>
      )}
    </div>
  );
};

export default TrackingLinksMode;
