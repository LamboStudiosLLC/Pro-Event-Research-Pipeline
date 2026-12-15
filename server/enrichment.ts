// Shared contact-enrichment logic, used by both the web app's
// /api/contacts-enrich route (server.ts) and the MCP server (server/mcp.ts).
// Pure fetch + Gemini: nothing here imports firebase-admin, so it is safe to
// bundle into the core API function.
import { Type, type GoogleGenAI } from "@google/genai";

export interface Contact {
  role?: string;
  name?: string;
  email?: string;
  phone?: string;
  social?: string;
  [key: string]: unknown;
}

const LINKUP_MCP_URL = "https://mcp.linkupapi.com/mcp";

// LinkUp answers over MCP with an SSE-style body: one or more `data: {...}`
// lines, each a JSON-RPC response whose first content item holds a JSON string.
// Returns the parsed inner JSON objects in order.
function parseLinkupPayloads(body: string): any[] {
  const out: any[] = [];
  for (const line of body.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data: ")) continue;
    try {
      const parsed = JSON.parse(trimmed.substring(6).trim());
      const innerText = parsed?.result?.content?.[0]?.text;
      if (innerText) out.push(JSON.parse(innerText));
    } catch (e) {
      console.error("Error parsing LinkUp JSON-RPC payload:", e);
    }
  }
  return out;
}

async function callLinkup(apiKey: string, action: string, params: Record<string, string>): Promise<any[]> {
  const response = await fetch(LINKUP_MCP_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": apiKey },
    body: JSON.stringify({
      jsonrpc: "2.0",
      // Unique id per request so concurrent calls never get swapped responses.
      id: Math.floor(Math.random() * 1000000000),
      method: "tools/call",
      params: { name: "linkupapi_enrich", arguments: { action, params } },
    }),
  });
  if (!response.ok) {
    console.error(`LinkUp ${action} failed: ${response.status} ${response.statusText}`);
    return [];
  }
  return parseLinkupPayloads(await response.text());
}

// The waterfall enricher: for each contact,
//   1. no LinkedIn URL yet  -> LinkUp enrich_person (name + company) to find it
//   2. no email yet + URL   -> LinkUp find_email (LinkedIn URL) to find the email
// Contacts that already have both are left alone (and cost no LinkUp credits).
// Errors on one contact never fail the batch; that contact comes back unchanged.
export async function enrichContactsWaterfall(
  contacts: Contact[],
  companyName: string,
  apiKey: string | undefined = process.env.LINKUP_API_KEY
): Promise<Contact[]> {
  if (!apiKey) {
    console.warn("WARNING: LINKUP_API_KEY environment variable is not set. Contact enrichment will be skipped.");
    return contacts;
  }

  return Promise.all(
    contacts.map(async (contact) => {
      if (!contact || !contact.name) return contact;
      try {
        const parts = contact.name.trim().split(/\s+/);
        const firstName = parts[0] || "";
        const lastName = parts.slice(1).join(" ") || "";

        let linkedinUrl = contact.social || "";
        let email = contact.email || "";

        if (!linkedinUrl && firstName) {
          console.log(`Searching LinkedIn profile for: ${contact.name} (${companyName})`);
          for (const inner of await callLinkup(apiKey, "enrich_person", {
            first_name: firstName,
            last_name: lastName,
            company_name: companyName || "",
          })) {
            if (inner?.linkedin_profile?.linkedin_url) {
              linkedinUrl = inner.linkedin_profile.linkedin_url;
            }
          }
        }

        if (!email && linkedinUrl) {
          console.log(`Retrieving email for ${contact.name} at: ${linkedinUrl}`);
          for (const inner of await callLinkup(apiKey, "find_email", { linkedin_url: linkedinUrl })) {
            if (inner?.email) {
              email = inner.email;
            } else if (Array.isArray(inner?.alternatives) && inner.alternatives.length > 0) {
              email = inner.alternatives[0];
            }
          }
        }

        return { ...contact, social: linkedinUrl || contact.social, email: email || contact.email };
      } catch (e: any) {
        console.error(`Error enriching contact ${contact?.name || "unknown"}:`, e.message);
        return contact;
      }
    })
  );
}

// Ask Gemini (with Google Search grounding) for up to 3 more contacts that are
// not already on the lead. Throws on failure: callers decide on any fallback.
export async function findMoreContactsWithGemini(
  ai: GoogleGenAI,
  companyName: string,
  existingNames: string[],
  searchType: "event" | "vendor" = "event"
): Promise<Contact[]> {
  const existingListStr = existingNames.length > 0 ? existingNames.join(", ") : "None";
  const prompt =
    searchType === "vendor"
      ? `Find 3 additional key contacts, executives, managers, or employees for the company/vendor "${companyName}".
      The following contacts are already in our list: [${existingListStr}].
      You MUST search for NEW contacts that are NOT in this list (do not return duplicates).

      Return a JSON object containing a list of contacts with their role, name, email, phone, and social handle (LinkedIn profile URL).`
      : `Find 3 additional key contacts, organizers, directors, or representatives for the trade show/conference/event "${companyName}".
      The following contacts are already in our list: [${existingListStr}].
      You MUST search for NEW contacts that are NOT in this list (do not return duplicates).

      Return a JSON object containing a list of contacts with their role, name, email, phone, and social handle (LinkedIn profile URL).`;

  const response = await ai.models.generateContent({
    model: "gemini-3.8-flash",
    contents: prompt,
    config: {
      tools: [{ googleSearch: {} }],
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          contacts: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                role: { type: Type.STRING },
                name: { type: Type.STRING },
                email: { type: Type.STRING, description: "Public email or empty" },
                phone: { type: Type.STRING, description: "Public phone or empty" },
                social: { type: Type.STRING, description: "LinkedIn URL or empty" },
              },
              required: ["role", "name"],
            },
          },
        },
        required: ["contacts"],
      },
    },
  });

  const result = JSON.parse(response.text ?? "{}");
  return (result.contacts || []).map((c: any) => ({
    role: c.role || "",
    name: c.name || "",
    email: c.email || "",
    phone: c.phone || "",
    social: c.social || "",
  }));
}

// ---- Email domain checks (also used by the Firecrawl scrape route) ----

export const ALLOWED_PUBLIC_DOMAINS = new Set([
  "gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "icloud.com",
  "aol.com", "mail.com", "zoho.com", "protonmail.com", "proton.me", "live.com",
]);

export const SOCIAL_AND_PLATFORM_DOMAINS = new Set([
  "twitter.com", "x.com", "linkedin.com", "facebook.com", "instagram.com",
  "youtube.com", "pinterest.com", "tiktok.com", "github.com", "medium.com",
]);

export function getBaseDomain(urlStr: string): string {
  try {
    let parsedUrl = urlStr.trim();
    if (!parsedUrl) return "";
    if (!/^https?:\/\//i.test(parsedUrl)) parsedUrl = "http://" + parsedUrl;
    return new URL(parsedUrl).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function isEmailDomainValid(email: string, validDomains: string[]): boolean {
  if (!email) return true;
  const parts = email.trim().toLowerCase().split("@");
  if (parts.length !== 2) return false;
  const emailDomain = parts[1];
  if (ALLOWED_PUBLIC_DOMAINS.has(emailDomain)) return true;
  return validDomains.some((d) => d && (emailDomain === d || emailDomain.endsWith("." + d)));
}

// Domains an email for this lead may legitimately use (the lead's website and,
// optionally, a scraped page's site), skipping social/platform hosts.
export function validDomainsFor(...urls: (string | undefined)[]): string[] {
  const out: string[] = [];
  for (const u of urls) {
    const d = getBaseDomain(u || "");
    if (d && !SOCIAL_AND_PLATFORM_DOMAINS.has(d) && !out.includes(d)) out.push(d);
  }
  return out;
}
