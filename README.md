# avspark-epg

A small XMLTV guide for the sports channels the Avspark app follows: Norway, Sweden, Denmark,
the UK, the Netherlands and the US (football only), about 78 channels.
A GitHub Actions job rebuilds it every 6 hours and commits it here.

## Feed URL

Paste this into the app under **Settings → External guide URL**:

```
https://raw.githubusercontent.com/SimonDu1/avspark-epg/main/guide.xml.gz
```


The file is gzipped XMLTV with 3 days of programmes (tvgids.nl channels: about 1 day).

- **Channel IDs** (`<channel id>`) come from the iptv-org site files, or the iptv-org database where the
  site file has none, for example `TV2Sport1.no`, `SkySportsF1.uk@HD`, `ESPN.us`. Each one is unique
  and country-specific (`Eurosport1.no` vs `Eurosport1.nl`). They never change, because the app stores its mappings by them.
- **Display names** are the full channel names (`Sky Sports Football`, not sky.com's `SkySp F'ball HD`),
  without HD suffixes. The same name can appear in more than one country (`ESPN` in NL and US, `V sport 1` in NO and SE).

## How it works

`.github/workflows/grab.yml` runs at minute 23 every 6 hours, and on demand from the Actions tab (**grab → Run workflow**). It:

1. clones [iptv-org/epg](https://github.com/iptv-org/epg) fresh, so fixes to its scrapers come in automatically, and runs `npm install`
2. grabs 3 days for the channels in `channels.xml` (`npm run grab --- --channels=… --days=3 --gzip --maxConnections=3`)
3. `scripts/fix-titles.mjs`: promotes `<sub-title>` to `<title>` where a source left the title out
4. `scripts/validate.mjs`: fails the job, so the committed guide is kept, if the file is missing, unparseable or under 4 KB, if under 70 % of channels have programmes in the next 24 h, or if there are under 200 programmes. It prints a per-channel table in the log, so you can see which source broke.
5. commits `guide.xml.gz` if the content changed, with a message like `guide: 35 channels, 1,618 programmes`

## Sources

| Country | Site | Used for |
|---|---|---|
| NO | `allente.no` | Main source for Norwegian channels |
| NO | `rikstv.no` | V sport 2 (not on allente.no) |
| SE | `allente.se` | Swedish channels, and Eurosport 2 for Norway |
| DK | `allente.dk` | Danish channels |
| UK | `sky.com` | Sky Sports channels, Premier Sports 1/2 |
| UK | `virgintvgo.virginmedia.com` | TNT Sports 1–4 (tv24.co.uk blocks the grabber with 403) |
| NL | `ziggogo.tv` | Ziggo Sport channels, ESPN, Eurosport 1/2 |
| NL | `tvgids.nl` | ESPN 2–4 (not in Ziggo's EPG) |
| US | `directv.com` | ESPN, FS1, NBC, CBS and other US channels (East Coast feeds) |
| US | `tvpassport.com` | UniMás (East), beIN Sports, beIN Sports en Español (not on directv.com) |

directv.com only answers requests from the US. Grabbing it from elsewhere (for example a
local test in Norway) gives 403 errors, but it works on GitHub's US-based runners. Don't use `tvtv.us`, which is marked broken upstream.

## Adding a channel

1. Find the channel in iptv-org/epg's site list, for example
   [`sites/allente.no/allente.no_no.channels.xml`](https://github.com/iptv-org/epg/blob/master/sites/allente.no/allente.no_no.channels.xml).
   Copy its `site` and `site_id` exactly. Don't guess `site_id`s.
2. Keep `site`, `site_id`, `lang` and `xmltv_id` exactly as in the site file. If its `xmltv_id` is empty,
   use the channel's ID in the [iptv-org database](https://iptv-org.github.io/) (for example `TV2Sport1.no`),
   or make up a similar one. Each `xmltv_id` must appear only once and be country-specific.
   Write the full, normal channel name as the element text (no HD/UHD): it becomes the display name in the guide.
   Prefer the primary site for the country (see Sources) over its fallbacks.
3. Add the line to `channels.xml` and run the workflow by hand to check the log.

To test locally (Node 22):

```bash
git clone --depth 1 https://github.com/iptv-org/epg.git /tmp/epg && (cd /tmp/epg && npm install)
REPO="$PWD"  # run these from this repo's folder
(cd /tmp/epg && npm run grab --- --channels="$REPO/channels.xml" --output=/tmp/out/guide.xml --days=3 --gzip --maxConnections=3)
node scripts/fix-titles.mjs /tmp/out/guide.xml.gz && node scripts/validate.mjs /tmp/out/guide.xml.gz
```

## If the scheduled runs stop

GitHub turns off scheduled workflows in public repos after 60 days without repository activity.
The job's own commits normally prevent this. If it does happen, open **Actions → grab** and click **Enable workflow**, then **Run workflow** once.

If a run fails validation, the log table shows which channels came back empty. Usually one
source site has changed, and it is fixed upstream in iptv-org/epg within a few days. The next run picks up the fix automatically.
