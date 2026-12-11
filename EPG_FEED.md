# avspark-epg — personal sports TV guide feed

> A **separate** small GitHub repository (not part of the Flutter app) that builds an XMLTV guide for the Norwegian and Nordic sports channels the user watches, on a schedule, and publishes it at a stable URL. The Avspark app downloads that URL (REQUIREMENTS §6.4).
>
> Why: the IPTV provider's own guide is incomplete for sports, and no free API lists which channels show which matches.

## 1. How it works

```
GitHub Actions (cron, every 6 h)
  └─ clone iptv-org/epg  →  npm install
  └─ grab guide for the channels in channels.xml (3 days)
  └─ validate the result
  └─ commit guide.xml.gz to this repo
App → downloads https://raw.githubusercontent.com/<user>/avspark-epg/main/guide.xml.gz
```

The grabber is the open-source **iptv-org/epg** project (https://github.com/iptv-org/epg). Don't copy its code into this repo. Clone it fresh in each workflow run so source fixes come in automatically.

## 2. Sources

The iptv-org `SITES.md` (checked Dec 2026) lists these working sources:

| Country | Site | Use for |
|---|---|---|
| NO | `allente.no` (~119 channels) | **Primary**: TV 2 Sport, V sport, Eurosport and so on |
| NO | `rikstv.no` (~80 channels) | Backup for NO channels Allente lacks or has broken data for |
| SE | `allente.se`, `tv24.se` | Swedish fallback channels |
| DK | `allente.dk` | Danish fallback channels |

Each site has a channel list at `sites/<site>/<site>.channels.xml` in iptv-org/epg, with the exact `site_id` and `xmltv_id` for every channel. **Read those files to build `channels.xml`. Never guess `site_id`s.**

## 3. Channels to include (`channels.xml`)

Pick the matching entries from the site channel lists. Start with these, confirm the exact names in the site files, and tell the user which ones you could not find:

**Norway (allente.no, falling back to rikstv.no)**
- TV 2 Sport 1, TV 2 Sport 2, TV 2 Sport Premium (1 and 2 if separate), TV 2 Direkte
- V sport 1, V sport 2, V sport 3, V sport+, V sport Premier League, V sport Football/Fotball (whatever exists), V sport Live channels if listed
- Eurosport Norge, Eurosport 1, Eurosport 2
- NRK1, NRK2 (national team matches, some cups), TVNorge, REX/MAX (Warner sports), Viaplay channels if listed

**Sweden (allente.se or tv24.se):** V sport 1/Premium/Fotboll/Motor (Swedish versions), TV4 Fotboll, TV4 Sport, TV4 Sportkanalen

**Denmark (allente.dk):** TV3 Sport, TV3+, V sport Ultra HD, TV 2 Sport (DK)

**F1:** whichever channel carries Formula 1 in each country (in Norway, check V sport and Viaplay channels, for example "V sport Motor"). Include it so F1 works when the season starts.

Keep the list to sports-relevant channels only (roughly 20–40), so runs are fast and the file stays small.

If two sources have the same channel, include only one (allente first) to avoid duplicate `xmltv_id`s.

## 4. Repository layout

```
avspark-epg/
├── README.md                 # what this is, how to add a channel, the feed URL
├── channels.xml              # the custom channel list (section 3)
├── guide.xml.gz              # output, committed by the workflow
├── scripts/
│   └── validate.mjs          # section 6
└── .github/workflows/
    └── grab.yml              # section 5
```

## 5. Workflow (`.github/workflows/grab.yml`)

- Triggers: `schedule` every 6 hours (use an off-the-hour minute, for example `23 */6 * * *`) and `workflow_dispatch` (manual run button).
- Steps:
  1. Check out this repo.
  2. Set up Node (LTS).
  3. `git clone --depth 1 https://github.com/iptv-org/epg.git` into a temp folder, then `npm install` there.
  4. Run the grab with this repo's `channels.xml`, **3 days**, gzip output, and moderate parallelism (for example 2–5 connections, to be polite to the sites). Check the iptv-org README for the current command and flags (at the time of writing it was `npm run grab --- --channels=<path> --output=<path> --days=3 --gzip --maxConnections=<n>`), since the CLI may have changed.
  5. Run `scripts/validate.mjs` on the output.
  6. If valid and changed, commit `guide.xml.gz` with a message like `guide: 34 channels, 2,140 programmes` using the GitHub Actions bot identity.
- `permissions: contents: write`.
- Timeout of about 20 min.

### Public or private repo
- **Public** (recommended): the raw URL works without a token, and Actions minutes are free. The repo only contains TV guide data, nothing personal.
- GitHub may disable scheduled workflows in a public repo after a long period without activity. The workflow's own commits normally keep it active, but mention in the README how to re-enable it if runs stop.

## 6. Validation (`scripts/validate.mjs`)

The workflow must **not** overwrite a good guide with a broken one. Fail the job (and skip the commit) if:
- The file is missing, can't be parsed, or is under a few KB
- Fewer than 70 % of the channels in `channels.xml` have at least one programme in the next 24 h
- Fewer than ~200 programmes in total

Print a short per-channel summary (channel → programme count) in the job log, so it's easy to see which source broke.

## 7. Output requirements (what the app expects)
- Standard XMLTV: `<channel id>` with at least one `<display-name>`, and `<programme start stop channel>` with `<title>` (and `<desc>` when available).
- Times with UTC offsets.
- `channel id` values must stay stable between runs (the app stores mappings by them).
- Gzipped, at a fixed path: `guide.xml.gz` on `main`.

## 8. Done when
- A manual run succeeds and commits `guide.xml.gz`.
- The job log shows programmes for TV 2 Sport 1/2 and the main V sport channels, including at least one football match title in the next 3 days.
- The README states the raw URL to paste into the app (Settings → External guide URL).
- Report to the user: which channels were included, which couldn't be found, and three example football titles from the guide (these show the title format for the app's parser).
