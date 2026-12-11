# avspark-epg

A small XMLTV guide for the Norwegian and Nordic sports channels the Avspark app follows.
A GitHub Actions job rebuilds it every 6 hours and commits it here.

## Feed URL

Paste this into the app under **Settings → External guide URL**:

```
https://raw.githubusercontent.com/<user>/avspark-epg/main/guide.xml.gz
```

Replace `<user>` with the GitHub account that owns this repository.

The file is gzipped XMLTV with 3 days of programmes. Channel IDs (`<channel id>`) are
iptv-org database IDs such as `TV2Sport1.no` and `VSport1.no`. They never change, because the app stores its mappings by them.

## How it works

`.github/workflows/grab.yml` runs at minute 23 every 6 hours, and on demand from the Actions tab (**grab → Run workflow**). It:

1. clones [iptv-org/epg](https://github.com/iptv-org/epg) fresh, so fixes to its scrapers come in automatically, and runs `npm install`
2. grabs 3 days for the channels in `channels.xml` (`npm run grab --- --channels=… --days=3 --gzip --maxConnections=3`)
3. `scripts/fix-titles.mjs`: promotes `<sub-title>` to `<title>` where a source left the title out
4. `scripts/validate.mjs`: fails the job, so the committed guide is kept, if the file is missing, unparseable or under 4 KB, if under 70 % of channels have programmes in the next 24 h, or if there are under 200 programmes. It prints a per-channel table in the log, so you can see which source broke.
5. commits `guide.xml.gz` if the content changed, with a message like `guide: 35 channels, 1,618 programmes`

## Sources

| Site | Used for |
|---|---|
| `allente.no` | Main source for Norwegian channels |
| `rikstv.no` | V sport 2 (not on allente.no) |
| `allente.se` | Swedish channels and Eurosport 2 |
| `allente.dk` | Danish channels |

## Adding a channel

1. Find the channel in iptv-org/epg's site list, for example
   [`sites/allente.no/allente.no_no.channels.xml`](https://github.com/iptv-org/epg/blob/master/sites/allente.no/allente.no_no.channels.xml).
   Copy its `site` and `site_id` exactly. Don't guess `site_id`s.
2. Set `xmltv_id` to the channel's ID in the [iptv-org database](https://iptv-org.github.io/) (for example `TV2Sport1.no`),
   or make up a similar stable ID if it isn't listed. Each `xmltv_id` must appear only once.
   Prefer allente over other sites for the same channel.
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
