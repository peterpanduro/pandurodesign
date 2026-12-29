"""Reads the fairs from a public Apple calendar and writes data/marknader.js.

Usage: CALENDAR_URL=webcal://... python3 fetch_fairs.py [--check | FILE]
--check reads the calendar and prints counts only. The job log is public, so
never print the address, an event, or an error message that could hold either.
"""
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import zlib
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

HOME = ZoneInfo("Europe/Stockholm")
MAX_BYTES = 5_000_000
MAX_NOTE = 500
HEADER = """/* Marknader. Den här filen skrivs automatiskt från kalendern "Marknader" i iPhone.
   Ändra i kalendern, inte här: allt som skrivs här försvinner vid nästa hämtning. */
window.MARKNADER = [
"""


class CalendarError(Exception):
    """A problem whose text is safe to show in a public log."""


def apple_https(url):
    try:
        u = urllib.parse.urlsplit(url.strip())
        host, port = u.hostname or "", u.port
    except ValueError:
        raise CalendarError("the calendar address is not a valid address") from None
    if u.scheme not in ("webcal", "https") or not host.endswith(".icloud.com") or port not in (None, 443) or u.username:
        raise CalendarError("the calendar address is not a webcal:// or https:// link to icloud.com")
    return urllib.parse.urlunsplit(("https", host, u.path, u.query, ""))


class AppleOnly(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return super().redirect_request(req, fp, code, msg, headers, apple_https(newurl))


def download(url):
    req = urllib.request.Request(apple_https(url), headers={"User-Agent": "pandurodesign-fairs"})
    try:
        with urllib.request.build_opener(AppleOnly).open(req, timeout=30) as r:
            raw = r.read(MAX_BYTES + 1)
    except CalendarError:
        raise
    except urllib.error.HTTPError as e:
        raise CalendarError(f"Apple answered HTTP {e.code}") from None
    except Exception as e:
        raise CalendarError(f"could not reach the calendar ({type(e).__name__})") from None
    return decode(raw)


def decode(raw):
    if raw[:2] == b"\x1f\x8b":                      # Apple compresses even when not asked to
        try:
            raw = zlib.decompressobj(31).decompress(raw, MAX_BYTES + 1)
        except zlib.error:
            raise CalendarError("the calendar could not be unpacked") from None
    if len(raw) > MAX_BYTES:
        raise CalendarError("the calendar is too large")
    raw = re.sub(rb"\r?\n[ \t]", b"", raw)            # join folded lines first: a fold can split a letter such as å
    return raw.decode("utf-8", "replace")


def unescape(value):
    return re.sub(r"\\(.)", lambda m: "\n" if m[1] in "nN" else m[1], value)


def note(value):
    """The notes with their line breaks, at most one empty line in a row."""
    lines = "\n".join(" ".join(p.split()) for p in unescape(value).split("\n"))
    out = re.sub(r"\n{3,}", "\n\n", lines).strip()
    return out if len(out) <= MAX_NOTE else out[:MAX_NOTE].rsplit(None, 1)[0] + " …"


def web(value):
    """A normal web address, or nothing (no javascript:, tel: or logins)."""
    value = value.strip()
    if re.match(r"[\w-]+(\.[\w-]+)+([/?#]|$)", value):      # typed without https://
        value = "https://" + value
    try:
        u = urllib.parse.urlsplit(value)
        ok = u.scheme in ("http", "https") and u.hostname and "@" not in u.netloc and not re.search(r"\s", value)
    except ValueError:
        ok = False
    return value if ok else ""


def text(value):
    value = unescape(value)
    return ", ".join(" ".join(p.split()).rstrip(",") for p in value.split("\n") if p.strip())


def when(params, value):
    """A date for all-day events, otherwise a Swedish local time."""
    if re.fullmatch(r"\d{8}", value):
        return datetime.strptime(value, "%Y%m%d").date()
    if value.endswith("Z"):
        return datetime.strptime(value, "%Y%m%dT%H%M%SZ").replace(tzinfo=timezone.utc).astimezone(HOME)
    zone = re.search(r'TZID="?([^";:]+)', params)
    try:
        tz = ZoneInfo(zone[1]) if zone else HOME
    except Exception:
        tz = HOME
    return datetime.strptime(value, "%Y%m%dT%H%M%S").replace(tzinfo=tz).astimezone(HOME)


def events(ics):
    ics = re.sub(r"\r?\n[ \t]", "", ics.lstrip("\ufeff"))
    if not ics.startswith("BEGIN:VCALENDAR") or not ics.rstrip().endswith("END:VCALENDAR"):
        raise CalendarError("the answer is not a complete calendar")
    stack, event = [], {}
    for line in re.split(r"\r?\n", ics):
        m = re.match(r'([A-Za-z0-9-]+)((?:;[^=]+=(?:"[^"]*"|[^";:]*))*):(.*)', line, re.S)
        if not m:
            continue
        name, params, value = m[1].upper(), m[2], m[3]
        if name == "BEGIN":
            stack.append(value)
            if value == "VEVENT":
                event = {}
        elif name == "END":
            if stack and stack.pop() == "VEVENT":
                yield event
        elif stack and stack[-1] == "VEVENT":       # not the alarms inside an event
            event[name] = (params, value)


def clock(t):
    return f"{t.hour}" if not t.minute else f"{t.hour}.{t.minute:02d}"


def fair(e):
    start = when(*e["DTSTART"])
    name = text(e.get("SUMMARY", ("", ""))[1])
    if not name:
        return None
    out = {"datum": "", "namn": name, "plats": text(e.get("LOCATION", ("", ""))[1])}
    if isinstance(start, datetime):
        end = max(when(*e["DTEND"]), start) if "DTEND" in e else start
        first, last, closes = start.date(), end.date(), clock(end)
        if last > first and end.hour == end.minute == 0:      # ends at midnight: the day before
            last, closes = last - timedelta(days=1), "24"
        out["tid"] = clock(start) + (f"–{closes}" if end != start else "")
    else:
        first = start
        last = max(when(*e["DTEND"]) - timedelta(days=1), first) if "DTEND" in e else first
    out["datum"] = first.isoformat()
    if last > first:
        out["slut"] = last.isoformat()
    for key, value in (("lank", web(e.get("URL", ("", ""))[1])), ("info", note(e.get("DESCRIPTION", ("", ""))[1]))):
        if value:
            out[key] = value
    return out


def fairs(ics, today):
    out, info = [], {"events": 0, "skipped": 0, "repeating": 0}
    for e in events(ics):
        info["events"] += 1
        if e.get("STATUS", ("", ""))[1].upper() == "CANCELLED":
            continue
        info["repeating"] += "RRULE" in e
        try:
            f = fair(e)
        except (KeyError, ValueError, TypeError):
            f = None
        if not f:
            info["skipped"] += 1
        elif f.get("slut", f["datum"]) >= today.isoformat():
            out.append(f)
    out.sort(key=lambda f: (f["datum"], f.get("tid", ""), f["namn"]))
    return out, info


def render(list_):
    return HEADER + "".join(f"  {json.dumps(f, ensure_ascii=False)},\n" for f in list_) + "];\n"


def main(argv):
    url = os.environ.get("CALENDAR_URL", "")
    if not url.strip():
        raise CalendarError("the secret CALENDAR_URL is missing or empty")
    found, info = fairs(download(url), datetime.now(HOME).date())
    print(f"events in the calendar: {info['events']}, upcoming fairs: {len(found)}, "
          f"without a place: {sum(not f['plats'] for f in found)}, without hours: {sum('tid' not in f for f in found)}, "
          f"with a link: {sum('lank' in f for f in found)}, with notes: {sum('info' in f for f in found)}")
    if info["skipped"]:
        print(f"::warning::{info['skipped']} event(s) had no name or a date that could not be read, and were left out")
    if info["repeating"]:
        print(f"::warning::{info['repeating']} event(s) repeat; only the first date is used")
    if argv != ["--check"]:
        with open(argv[0], "w", encoding="utf-8") as fh:
            fh.write(render(found))


if __name__ == "__main__":
    try:
        main(sys.argv[1:] or ["data/marknader.js"])
    except CalendarError as e:
        sys.exit(f"::error::{e}")
    except Exception as e:                          # no traceback: it could show the address
        sys.exit(f"::error::unexpected problem ({type(e).__name__})")
