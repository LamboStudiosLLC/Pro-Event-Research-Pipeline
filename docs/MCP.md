# Druid pipeline MCP server

`/api/mcp` is a remote [MCP](https://modelcontextprotocol.io) server so Claude
(claude.ai, Claude Desktop, Claude Code) can work the pipeline directly instead of
exporting CSVs and flipping statuses by hand.

It runs as its own Vercel function (`api/mcp/index.ts` → `server/mcpApp.ts` →
`server/mcp.ts`), next to the Chrome extension API, using the same Firebase Admin
credentials (`GOOGLE_WIF_CONFIG` / `FIREBASE_SERVICE_ACCOUNT`) and the same
`LINKUP_API_KEY` and `GEMINI_API_KEY` the web app already has.

## Tools

| Tool | What it does |
| - | - |
| `list_projects` | Projects (usually one per show) with lead counts by status |
| `list_leads` | Leads in a project, filter by status, type, name, has email |
| `get_lead` | One lead with all contacts and every action note |
| `add_leads` | Add events/vendors (+ contacts) as Initial and claim them. Skips duplicates in the project and leads someone else has claimed or retired |
| `enrich_lead` | The waterfall enricher: LinkUp finds LinkedIn from name + company, then the email from LinkedIn. Only contacts missing one of those are looked up. `find_more` first asks Gemini for up to 3 new contacts. Saves to the lead |
| `update_contact` | Add, edit or remove a contact (e.g. an email found elsewhere) |
| `update_lead_status` | Initial / Contacted / Responded (+ outcome), optional note in the same call. Syncs `claimed_leads` and stamps `contactedAt` for the leaderboard, like the app |
| `add_note` | Add a dated action note (newest first, also sets the general notes field, like the app) |

Leads and projects can be passed by id or by name (`"ProMat"`, `"Acme Robotics"`).

**Cost:** `enrich_lead` spends LinkUp credits (up to 2 calls per contact) and
`find_more` one Gemini call with search grounding. Contacts that already have both
an email and a LinkedIn URL cost nothing.

## Auth

One static bearer key, mapped to one Firebase user. Requests without
`Authorization: Bearer $MCP_API_KEY` (or `x-api-key`) get a 401. If `MCP_API_KEY`
is unset the endpoint returns 503, so it's off until configured. The MCP has the
same access as that user in the web app (their projects and their claims), via
Firebase Admin.

To rotate: change `MCP_API_KEY` in Vercel, redeploy, update the connector.

## Setup

1. Generate a key: `openssl rand -hex 32`
2. Vercel → project → Settings → Environment Variables (Production), add:
   - `MCP_API_KEY` = the key
   - `MCP_USER_EMAIL` = the email you sign in to the app with (or `MCP_USER_UID`)
   - optional `MCP_DEFAULT_PROJECT` (e.g. `ProMat`) and `MCP_TIMEZONE`
3. Redeploy.
4. claude.ai → Settings → Connectors → Add custom connector:
   - URL: `https://<your-app-domain>/api/mcp`
   - Authentication: request header `Authorization` = `Bearer <key>`

   Claude Code: `claude mcp add --transport http druid https://<your-app-domain>/api/mcp --header "Authorization: Bearer <key>"`

Smoke test:

```bash
curl -s https://<your-app-domain>/api/mcp \
  -H "Authorization: Bearer $MCP_API_KEY" \
  -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_projects","arguments":{}}}'
```

## Local dev

`npm run dev` serves `/api/mcp` from the same process as the rest of the API
(as it does for `/api/extension`). Use `gcloud auth application-default login`
or the Firestore emulator (`FIRESTORE_EMULATOR_HOST`).
