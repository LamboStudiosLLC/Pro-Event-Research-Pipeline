// A vendor lead's show is a link to the event's record in the shared
// claimed_leads list: `showId` is that claim's document id and `show` is the
// event name at the time it was linked (kept so the label still renders if the
// claim is later removed).
export interface ShowRef {
  showId: string;
  show: string;
}

export function showFields(src?: { show?: string; showId?: string } | null): Partial<ShowRef> {
  if (!src?.show) return {};
  return src.showId ? { show: src.show, showId: src.showId } : { show: src.show };
}
