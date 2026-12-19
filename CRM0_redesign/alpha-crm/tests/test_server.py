# -*- coding: utf-8 -*-
"""Run with:  python -m unittest discover -s tests -v"""
import os
import shutil
import sqlite3
import sys
import tempfile
import threading
import time
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import app as crm  # noqa: E402


def rec(i, **kw):
    d = {"id": i, "nom": "Item " + i}
    d.update(kw)
    return d


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.store = crm.Store(self.tmp)
        self.app = crm.create_app(self.store, dev=False)
        self.c = self.app.test_client()

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def state(self):
        return self.c.get("/api/state").get_json()

    def save(self, payload, expect=200):
        r = self.c.post("/api/save", json=payload)
        self.assertEqual(r.status_code, expect, r.get_data(as_text=True))
        return r.get_json()


class TestSaveLoad(Base):
    def test_fresh_database_is_not_initialized(self):
        s = self.state()
        self.assertFalse(s["initialized"])
        self.assertEqual(s["rev"], 0)
        self.assertEqual(s["db"], {})
        self.assertFalse(s["dev"])

    def test_first_save_then_load(self):
        out = self.save({
            "rev": 0,
            "company": {"nom": "Ma Société é à ü"},
            "TIMBRE": 1,
            "collections": {"clients": {"order": ["a", "b"], "upsert": [rec("a"), rec("b", tel="20 111 222")]}},
        })
        self.assertEqual(out["rev"], 1)
        s = self.state()
        self.assertTrue(s["initialized"])
        self.assertEqual([r["id"] for r in s["db"]["clients"]], ["a", "b"])
        self.assertEqual(s["db"]["clients"][1]["tel"], "20 111 222")
        self.assertEqual(s["company"]["nom"], "Ma Société é à ü")
        self.assertEqual(s["TIMBRE"], 1)

    def test_nested_documents_round_trip_exactly(self):
        doc = {
            "id": "d1", "type": "facture", "lignes": [{"produit": "p1", "qte": 2.5, "pu": 120.125}],
            "paiement": None, "physicalReturn": False, "signatureImage": "data:image/png;base64," + "A" * 200000,
        }
        self.save({"rev": 0, "collections": {"documents": {"order": ["d1"], "upsert": [doc]}}})
        self.assertEqual(self.state()["db"]["documents"][0], doc)

    def test_update_only_changes_sent_records(self):
        self.save({"rev": 0, "collections": {"clients": {"order": ["a", "b"], "upsert": [rec("a"), rec("b")]}}})
        self.save({"rev": 1, "collections": {"clients": {"order": ["a", "b"], "upsert": [rec("b", nom="Changed")]}}})
        rows = self.state()["db"]["clients"]
        self.assertEqual([r["nom"] for r in rows], ["Item a", "Changed"])

    def test_delete(self):
        self.save({"rev": 0, "collections": {"clients": {"order": ["a", "b", "c"], "upsert": [rec("a"), rec("b"), rec("c")]}}})
        self.save({"rev": 1, "collections": {"clients": {"order": ["a", "c"], "upsert": []}}})
        self.assertEqual([r["id"] for r in self.state()["db"]["clients"]], ["a", "c"])

    def test_empty_the_whole_collection(self):
        self.save({"rev": 0, "collections": {"clients": {"order": ["a"], "upsert": [rec("a")]}}})
        self.save({"rev": 1, "collections": {"clients": {"order": [], "upsert": []}}})
        self.assertEqual(self.state()["db"]["clients"], [])

    def test_reorder_and_insert_in_the_middle(self):
        self.save({"rev": 0, "collections": {"clients": {"order": ["a", "b"], "upsert": [rec("a"), rec("b")]}}})
        self.save({"rev": 1, "collections": {"clients": {"order": ["b", "x", "a"], "upsert": [rec("x")]}}})
        self.assertEqual([r["id"] for r in self.state()["db"]["clients"]], ["b", "x", "a"])

    def test_meta_only_save(self):
        self.save({"rev": 0, "company": {}, "TIMBRE": 0, "collections": {}})
        self.save({"rev": 1, "TIMBRE": 1, "collections": {}})
        s = self.state()
        self.assertEqual(s["TIMBRE"], 1)
        self.assertEqual(s["rev"], 2)

    def test_data_is_really_in_sqlite_tables(self):
        self.save({"rev": 0, "collections": {"produits": {"order": ["p1"], "upsert": [rec("p1", prix=2450)]}}})
        con = sqlite3.connect(self.store.db_path)
        self.assertEqual(con.execute('SELECT id FROM "produits"').fetchall(), [("p1",)])
        con.close()


class TestConflictsAndValidation(Base):
    def test_stale_revision_is_rejected_and_nothing_is_written(self):
        self.save({"rev": 0, "collections": {"clients": {"order": ["a"], "upsert": [rec("a")]}}})
        self.save({"rev": 0, "collections": {"clients": {"order": ["a", "z"], "upsert": [rec("z")]}}}, expect=409)
        self.assertEqual([r["id"] for r in self.state()["db"]["clients"]], ["a"])

    def test_failed_save_is_rolled_back_completely(self):
        self.save({"rev": 0, "collections": {"clients": {"order": ["a"], "upsert": [rec("a")]}}})
        bad = {"rev": 1, "collections": {
            "clients": {"order": ["a", "b"], "upsert": [rec("b")]},                 # valid
            "produits": {"order": ["p1", "p1"], "upsert": [rec("p1")]},              # invalid (duplicate)
        }}
        self.save(bad, expect=400)
        s = self.state()
        self.assertEqual([r["id"] for r in s["db"]["clients"]], ["a"])
        self.assertNotIn("produits", s["db"])
        self.assertEqual(s["rev"], 1)

    def test_invalid_payloads(self):
        bad = [
            {"collections": {}},                                                           # no rev
            {"rev": "0", "collections": {}},                                               # rev not int
            {"rev": 0, "collections": []},                                                 # collections not dict
            {"rev": 0, "collections": {"clients": {"order": ["a"], "upsert": [{"nom": "x"}]}}},          # no id
            {"rev": 0, "collections": {"clients": {"order": ["a"], "upsert": [rec("b")]}}},              # upsert not in order
            {"rev": 0, "collections": {"clients": {"order": ["ghost"], "upsert": []}}},                  # unknown id
            {"rev": 0, "collections": {"clients": {"order": [1], "upsert": []}}},                        # id not a string
            {"rev": 0, "collections": {"x; DROP TABLE meta": {"order": [], "upsert": []}}},               # injection attempt
            {"rev": 0, "collections": {"meta": {"order": [], "upsert": []}}},                            # reserved name
            {"rev": 0, "company": "nope", "collections": {}},
            {"rev": 0, "TIMBRE": "1", "collections": {}},
        ]
        for p in bad:
            with self.subTest(payload=p):
                self.save(p, expect=400)
        self.assertEqual(self.state()["rev"], 0)

    def test_malformed_json_body(self):
        r = self.c.post("/api/save", data="{not json", content_type="application/json")
        self.assertEqual(r.status_code, 400)


class TestSecurity(Base):
    def test_rejects_foreign_host_header(self):
        r = self.c.get("/api/state", headers={"Host": "evil.example.com:48231"})
        self.assertEqual(r.status_code, 403)

    def test_rejects_foreign_origin(self):
        r = self.c.post("/api/save", json={"rev": 0, "collections": {}}, headers={"Origin": "https://evil.example.com"})
        self.assertEqual(r.status_code, 403)
        self.assertEqual(self.state()["rev"], 0)

    def test_accepts_same_origin(self):
        r = self.c.post("/api/save", json={"rev": 0, "collections": {}}, headers={"Origin": "http://127.0.0.1:48231"})
        self.assertEqual(r.status_code, 200)

    def test_rejects_non_json_post(self):
        r = self.c.post("/api/save", data='{"rev":0,"collections":{}}', content_type="text/plain")
        self.assertEqual(r.status_code, 415)
        self.assertEqual(self.state()["rev"], 0)

    def test_path_traversal_blocked(self):
        for p in ("/../app.py", "/..%2fapp.py", "/js/../../app.py"):
            self.assertIn(self.c.get(p).status_code, (400, 404), p)

    def test_unknown_api_route(self):
        self.assertEqual(self.c.get("/api/nothing").status_code, 404)


class TestStatic(Base):
    def test_index_and_assets(self):
        r = self.c.get("/")
        self.assertEqual(r.status_code, 200)
        self.assertIn(b"Alpha CRM", r.data)
        self.assertEqual(r.headers["Cache-Control"], "no-cache")
        self.assertEqual(self.c.get("/js/core/store.js").status_code, 200)
        self.assertEqual(self.c.get("/css/Print.css").status_code, 200)

    def test_ping(self):
        self.assertEqual(self.c.get("/api/ping").get_json(), {"app": "alpha-crm", "ok": True})


class TestBackupAndRecovery(Base):
    def test_no_backup_for_empty_db(self):
        self.assertIsNone(self.store.backup_if_due())

    def test_backup_created_and_is_a_valid_database(self):
        self.save({"rev": 0, "collections": {"clients": {"order": ["a"], "upsert": [rec("a")]}}})
        path = self.store.backup_if_due()
        self.assertTrue(path and os.path.exists(path))
        con = sqlite3.connect(path)
        self.assertEqual(con.execute('SELECT id FROM "clients"').fetchall(), [("a",)])
        con.close()
        self.assertIsNone(self.store.backup_if_due())  # not due again right away

    def test_old_backups_are_pruned(self):
        self.save({"rev": 0, "collections": {}})
        for i in range(crm.BACKUP_KEEP + 5):
            open(os.path.join(self.store.backup_dir, "crm-2020%04d-000000-auto.db" % i), "w").close()
        self.store.backup()
        self.assertEqual(len(self.store.list_backups()), crm.BACKUP_KEEP)

    def test_corrupted_database_is_replaced_by_latest_backup(self):
        self.save({"rev": 0, "collections": {"clients": {"order": ["a"], "upsert": [rec("a")]}}})
        self.store.backup()
        with open(self.store.db_path, "wb") as f:
            f.write(b"this is not a sqlite database" * 100)
        for ext in ("-wal", "-shm"):
            try:
                os.remove(self.store.db_path + ext)
            except OSError:
                pass
        store2 = crm.Store(self.tmp)
        s = store2.get_state()
        self.assertEqual([r["id"] for r in s["db"]["clients"]], ["a"])
        self.assertTrue(any(f.startswith("crm.corrupt-") for f in os.listdir(self.tmp)))

    def test_data_survives_restart(self):
        self.save({"rev": 0, "collections": {"clients": {"order": ["a"], "upsert": [rec("a")]}}})
        store2 = crm.Store(self.tmp)
        self.assertEqual(store2.get_state()["db"]["clients"][0]["id"], "a")


class TestConcurrency(Base):
    def test_parallel_writers_never_corrupt_or_lose_acknowledged_writes(self):
        self.save({"rev": 0, "collections": {"clients": {"order": [], "upsert": []}}})
        ok, conflicts, errors = [], [], []

        def worker(n):
            c = self.app.test_client()
            for i in range(10):
                while True:
                    s = c.get("/api/state").get_json()
                    ids = [r["id"] for r in s["db"].get("clients", [])]
                    new = "w%d_%d" % (n, i)
                    r = c.post("/api/save", json={"rev": s["rev"], "collections": {"clients": {"order": ids + [new], "upsert": [rec(new)]}}})
                    if r.status_code == 200:
                        ok.append(new)
                        break
                    if r.status_code == 409:
                        conflicts.append(1)
                        continue
                    errors.append(r.get_data(as_text=True))
                    return

        threads = [threading.Thread(target=worker, args=(n,)) for n in range(6)]
        [t.start() for t in threads]
        [t.join() for t in threads]
        self.assertEqual(errors, [])
        ids = [r["id"] for r in self.state()["db"]["clients"]]
        self.assertEqual(sorted(ids), sorted(ok))
        self.assertEqual(len(ids), 60)


if __name__ == "__main__":
    unittest.main()
