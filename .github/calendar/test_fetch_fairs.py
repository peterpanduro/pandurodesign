import contextlib
import gzip
import io
import json
import os
import unittest
from datetime import date
from unittest import mock

import fetch_fairs as ff

TODAY = date(2027, 3, 1)


def cal(*events):
    body = "".join("BEGIN:VEVENT\r\n" + e.replace("\n", "\r\n") + "\r\nEND:VEVENT\r\n" for e in events)
    return "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VTIMEZONE\r\nBEGIN:STANDARD\r\nDTSTART:19961027T030000\r\nEND:STANDARD\r\nEND:VTIMEZONE\r\n" + body + "END:VCALENDAR\r\n"


def one(event):
    return ff.fairs(cal(event), TODAY)[0]


class Fairs(unittest.TestCase):
    def test_two_days_with_hours_and_apple_address(self):
        e = ('DTSTART;TZID=Europe/Stockholm:20270417T100000\nDTEND;TZID=Europe/Stockholm:20270418T163000\n'
             'SUMMARY:Vår\\, marknad\nLOCATION:Folkets hus\\nStorgatan 1\\, Or\n ten\nDESCRIPTION:Bord 12\\n\\n\\n\\nFri entré\\, välkomna\nURL;VALUE=URI:https://example.se/a?b=1\n'
             'BEGIN:VALARM\nDESCRIPTION:x\nSUMMARY:larm\nEND:VALARM')
        self.assertEqual(one(e), [{"datum": "2027-04-17", "slut": "2027-04-18", "tid": "10–16.30",
                                   "namn": "Vår, marknad", "plats": "Folkets hus, Storgatan 1, Orten",
                                   "lank": "https://example.se/a?b=1", "info": "Bord 12\n\nFri entré, välkomna"}])

    def test_only_web_links(self):
        self.assertEqual(ff.web("www.example.se"), "https://www.example.se")
        self.assertEqual(ff.web("folketshus.se/marknad"), "https://folketshus.se/marknad")
        for bad in ("", "se hemsidan", "a@example.se", "javascript:alert(1)", "data:text/html,x", "tel:123", "https://", "https://a@example.se", "https://a b.se", "https://[x"):
            self.assertEqual(ff.web(bad), "")

    def test_long_note_is_cut_at_a_word(self):
        out = ff.note("ord " * 400)
        self.assertLessEqual(len(out), ff.MAX_NOTE + 2)
        self.assertTrue(out.endswith("ord …"))

    def test_all_day_end_is_exclusive(self):
        e = "SUMMARY:A\nDTSTART;VALUE=DATE:20270417\nDTEND;VALUE=DATE:202704%s"
        self.assertEqual(one(e % 18), [{"datum": "2027-04-17", "namn": "A", "plats": ""}])
        self.assertEqual(one(e % 19)[0]["slut"], "2027-04-18")

    def test_ends_at_midnight(self):
        self.assertEqual(one("SUMMARY:A\nDTSTART:20270417T180000\nDTEND:20270418T000000"),
                         [{"datum": "2027-04-17", "tid": "18–24", "namn": "A", "plats": ""}])

    def test_fold_inside_a_letter_and_odd_separator(self):
        raw = cal("SUMMARY:V@r\u2028dag\nDTSTART;VALUE=DATE:20270417").encode().replace(b"@", b"\xc3\r\n \xa5")
        self.assertEqual(ff.fairs(ff.decode(raw), TODAY)[0][0]["namn"], "Vår dag")

    def test_utc_becomes_swedish_time(self):
        f = one("SUMMARY:A\nDTSTART:20270717T080000Z\nDTEND:20270717T140000Z")[0]
        self.assertEqual((f["datum"], f["tid"]), ("2027-07-17", "10–16"))

    def test_quoted_parameter_with_colon(self):
        f = one('SUMMARY:A\nDTSTART;VALUE=DATE:20270417\nLOCATION;X-T="a:b;c":Torget')[0]
        self.assertEqual(f["plats"], "Torget")

    def test_past_cancelled_and_broken_are_left_out(self):
        got, info = ff.fairs(cal("SUMMARY:Old\nDTSTART;VALUE=DATE:20270228\nDTEND;VALUE=DATE:20270301",
                                 "SUMMARY:No\nSTATUS:CANCELLED\nDTSTART;VALUE=DATE:20270417",
                                 "SUMMARY:Bad\nDTSTART:soon", "DTSTART;VALUE=DATE:20270417",
                                 "SUMMARY:Today\nDTSTART;VALUE=DATE:20270301"), TODAY)
        self.assertEqual([f["namn"] for f in got], ["Today"])
        self.assertEqual(info["skipped"], 2)

    def test_incomplete_answer_is_refused(self):
        for bad in ("", "<html></html>", cal()[:-20]):
            with self.assertRaises(ff.CalendarError):
                ff.fairs(bad, TODAY)

    def test_compressed_answer(self):
        self.assertEqual(ff.decode(gzip.compress("Å".encode())), "Å")
        for bad in (b"\x1f\x8bnope", gzip.compress(b"0" * (ff.MAX_BYTES + 1))):
            with self.assertRaises(ff.CalendarError):
                ff.decode(bad)

    def test_only_apple_addresses(self):
        self.assertEqual(ff.apple_https("webcal://p1-caldav.icloud.com/published/2/x\n"), "https://p1-caldav.icloud.com/published/2/x")
        for bad in ("http://p1.icloud.com/x", "https://icloud.com.evil.se/x", "https://evilicloud.com/x", "file:///etc/passwd", "https://a@p1.icloud.com/x", "https://[x"):
            with self.assertRaises(ff.CalendarError):
                ff.apple_https(bad)

    def test_file_is_a_plain_list(self):
        out = ff.render(one('SUMMARY:"];alert(1)//\nDTSTART;VALUE=DATE:20270417'))
        body = out.split("window.MARKNADER = ", 1)[1].rstrip().rstrip(";")
        self.assertEqual(json.loads(body.replace(",\n]", "\n]"))[0]["namn"], '"];alert(1)//')

    def test_check_prints_no_event_text(self):
        ics = cal("SUMMARY:Hemlig\nLOCATION:Hemma\nDESCRIPTION:Privat\nURL:https://dold.se\nDTSTART;VALUE=DATE:20990417")
        buf = io.StringIO()
        with mock.patch.dict(os.environ, CALENDAR_URL="webcal://p1.icloud.com/tok"), mock.patch.object(ff, "download", return_value=ics), contextlib.redirect_stdout(buf):
            ff.main(["--check"])
        self.assertIn("upcoming fairs: 1", buf.getvalue())
        for secret in ("Hemlig", "Hemma", "Privat", "dold", "tok"):
            self.assertNotIn(secret, buf.getvalue())


if __name__ == "__main__":
    unittest.main()
