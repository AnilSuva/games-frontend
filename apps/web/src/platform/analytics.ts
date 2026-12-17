// Never include room codes, fragments or arbitrary query parameters in page views.
export function filterAnalyticsEvent<T extends { url: string }>(event: T): T | null {
  try {
    const url = new URL(event.url);
    url.hash = "";
    const query = url.searchParams;
    const campaign = new URLSearchParams();
    for (const key of ["utm_source", "utm_medium", "utm_campaign"]) {
      const value = query.get(key);
      if (value) campaign.set(key, value);
    }
    url.search = campaign.toString();
    return { ...event, url: url.href };
  } catch {
    return null;
  }
}
