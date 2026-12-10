import { useEffect, useMemo, useState } from 'react';
import { collection, addDoc, onSnapshot, query as fsQuery, serverTimestamp, where } from 'firebase/firestore';
import { Search, Tag, X, Loader2, CheckCircle } from 'lucide-react';
import { db } from '@/src/lib/firebase';
import { useFirebase } from './FirebaseProvider';
import { ClaimedLead } from '@/src/types';
import { isLeadMatch, normalizeDomain, normalizeName } from '@/src/lib/leadMatching';
import { ShowRef } from '@/src/lib/show';
import { cn } from '@/src/lib/utils';

interface SearchHit {
  eventName: string;
  website?: string;
  eventDate?: string;
  date?: string;
  city?: string;
  location?: string;
}

interface ShowPickerProps {
  value: ShowRef | null;
  onChange: (value: ShowRef | null) => void;
  autoFocus?: boolean;
}

// Pick the show (trade show / event) a set of vendors belongs to. Suggests
// events already claimed in the shared claimed_leads list; if the show isn't
// there, searches events and claims the chosen one so every vendor links to
// the same record.
export default function ShowPicker({ value, onChange, autoFocus }: ShowPickerProps) {
  const { user } = useFirebase();
  const [claimedEvents, setClaimedEvents] = useState<ClaimedLead[]>([]);
  const [text, setText] = useState('');
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [claiming, setClaiming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    const q = fsQuery(collection(db, 'claimed_leads'), where('searchType', '==', 'event'));
    return onSnapshot(q, snap => {
      setClaimedEvents(snap.docs.map(d => ({ ...(d.data() as any), claimId: d.id } as ClaimedLead)));
    });
  }, [user]);

  const suggestions = useMemo(() => {
    const needle = normalizeName(text);
    if (!needle) return [];
    return claimedEvents
      .filter(c => normalizeName(c.eventName || '').includes(needle) || (c.eventName || '').toLowerCase().includes(text.trim().toLowerCase()))
      .sort((a, b) => (a.eventName || '').localeCompare(b.eventName || ''))
      .slice(0, 8);
  }, [claimedEvents, text]);

  const pick = (claim: ClaimedLead) => {
    onChange({ showId: claim.claimId, show: claim.eventName });
    setText('');
    setHits(null);
    setError(null);
  };

  const runSearch = async () => {
    const q = text.trim();
    if (!q) return;
    setSearching(true);
    setError(null);
    setHits(null);
    try {
      const res = await fetch('/api/browse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ searchType: 'event', eventName: q, page: 1 }),
      });
      if (!res.ok) throw new Error(`Event search failed (${res.status})`);
      const data = await res.json();
      setHits(Array.isArray(data?.results) ? data.results : []);
    } catch (e: any) {
      setError(e?.message || 'Event search failed');
    } finally {
      setSearching(false);
    }
  };

  const claimHit = async (hit: SearchHit) => {
    if (!user) return;
    // Someone may have claimed it since the suggestions were built
    const existing = claimedEvents.find(c => isLeadMatch(
      { eventName: hit.eventName, website: hit.website },
      { eventName: c.eventName, website: c.website }
    ));
    if (existing) { pick(existing); return; }

    setClaiming(hit.eventName);
    setError(null);
    try {
      const eventDate = (hit.eventDate && hit.eventDate !== 'N/A' ? hit.eventDate : '') || hit.date || '';
      const ref = await addDoc(collection(db, 'claimed_leads'), {
        eventName: hit.eventName,
        website: hit.website || '',
        normalizedDomain: normalizeDomain(hit.website || ''),
        normalizedName: normalizeName(hit.eventName),
        searchType: 'event',
        eventDate,
        claimedBy: user.uid,
        claimedByName: user.displayName || user.email || '',
        claimedAt: serverTimestamp(),
        status: 'Initial',
      });
      onChange({ showId: ref.id, show: hit.eventName });
      setText('');
      setHits(null);
    } catch (e: any) {
      setError(e?.message || 'Could not claim that event');
    } finally {
      setClaiming(null);
    }
  };

  if (value) {
    return (
      <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-indigo-500/10 border border-indigo-500/30 max-w-sm">
        <Tag className="h-3.5 w-3.5 text-indigo-300 shrink-0" />
        <span className="text-xs font-semibold text-white truncate flex-1" title={value.show}>{value.show}</span>
        <button type="button" onClick={() => onChange(null)} className="text-slate-400 hover:text-white cursor-pointer" title="Change show">
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5 max-w-sm">
      <div className="relative">
        <Search className="h-3.5 w-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={text}
          autoFocus={autoFocus}
          onChange={e => { setText(e.target.value); setHits(null); setError(null); }}
          onKeyDown={e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              if (suggestions.length === 1) pick(suggestions[0]); else runSearch();
            }
          }}
          placeholder="Search for the show, e.g. NRF"
          className="w-full bg-zinc-950/60 border border-white/10 rounded-xl pl-8 pr-3 py-2 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-primary/50"
        />
      </div>

      {text.trim() && (
        <div className="rounded-xl border border-white/10 bg-[#0e0f14] p-1 flex flex-col gap-0.5 max-h-64 overflow-y-auto custom-scrollbar">
          {suggestions.length > 0 && (
            <div className="px-2 pt-1 pb-0.5 text-[8.5px] font-extrabold uppercase text-slate-500 tracking-wider">Claimed shows</div>
          )}
          {suggestions.map(c => (
            <button
              key={c.claimId}
              type="button"
              onClick={() => pick(c)}
              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/5 cursor-pointer"
            >
              <span className="block text-[11px] font-semibold text-white truncate">{c.eventName}</span>
              <span className="block text-[9px] text-slate-500 truncate">
                {[c.eventDate, c.claimedByName && `claimed by ${c.claimedByName}`].filter(Boolean).join(' · ')}
              </span>
            </button>
          ))}

          {hits === null && (
            <button
              type="button"
              onClick={runSearch}
              disabled={searching}
              className="w-full text-left px-2.5 py-1.5 rounded-lg text-[11px] text-primary hover:bg-white/5 cursor-pointer flex items-center gap-1.5 disabled:opacity-60"
            >
              {searching ? <Loader2 className="h-3 w-3 animate-spin" /> : <Search className="h-3 w-3" />}
              {searching ? 'Searching events…' : `Not listed? Search events for "${text.trim()}"`}
            </button>
          )}

          {hits !== null && (
            <>
              <div className="px-2 pt-1.5 pb-0.5 text-[8.5px] font-extrabold uppercase text-slate-500 tracking-wider">Event search · pick to claim</div>
              {hits.length === 0 && <div className="px-2.5 py-1.5 text-[10px] text-slate-500 italic">No events found</div>}
              {hits.map((h, i) => {
                const already = claimedEvents.find(c => isLeadMatch(
                  { eventName: h.eventName, website: h.website },
                  { eventName: c.eventName, website: c.website }
                ));
                return (
                  <button
                    key={`${h.eventName}-${i}`}
                    type="button"
                    disabled={!!claiming}
                    onClick={() => already ? pick(already) : claimHit(h)}
                    className={cn("w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/5 cursor-pointer disabled:opacity-60")}
                  >
                    <span className="flex items-center gap-1.5 text-[11px] font-semibold text-white">
                      <span className="truncate">{h.eventName}</span>
                      {claiming === h.eventName && <Loader2 className="h-3 w-3 animate-spin shrink-0" />}
                      {already && <CheckCircle className="h-3 w-3 text-amber-400 shrink-0" />}
                    </span>
                    <span className="block text-[9px] text-slate-500 truncate">
                      {already
                        ? `Already claimed${already.claimedByName ? ` by ${already.claimedByName}` : ''}: links to that record`
                        : [h.eventDate || h.date, h.city || h.location, h.website].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                );
              })}
            </>
          )}
        </div>
      )}

      {error && <p className="text-[10px] text-red-400">{error}</p>}
    </div>
  );
}
