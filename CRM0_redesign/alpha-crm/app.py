# -*- coding: utf-8 -*-
"""
Alpha CRM - local backend (Flask + SQLite).

* Serves the web app (./static) on http://127.0.0.1:<port>/
* Stores all data in a single SQLite file on the user's PC
* Works 100% offline, listens on the loopback interface only

Run:   python app.py [--dev] [--no-browser] [--port N] [--data-dir PATH]
"""
import argparse
import contextlib
import io
import json
import logging
import os
import re
import shutil
import sqlite3
import sys
import threading
import time
import webbrowser
from datetime import datetime
from logging.handlers import RotatingFileHandler
from urllib.parse import urlparse
from urllib.request import urlopen

# A PyInstaller "--noconsole" build has no stdout/stderr: give them a sink,
# otherwise any print()/logging to the console would crash the server.
if sys.stdout is None:
    sys.stdout = open(os.devnull, "w")
if sys.stderr is None:
    sys.stderr = open(os.devnull, "w")

from flask import Flask, jsonify, request, send_from_directory  # noqa: E402
from werkzeug.exceptions import HTTPException  # noqa: E402
from werkzeug.serving import ThreadedWSGIServer  # noqa: E402

APP_ID = "alpha-crm"
APP_NAME = "AlphaCRM"
HOST = "127.0.0.1"
DEFAULT_PORT = 48231
PORT_TRIES = 10            # if the port is taken by another program, try the next ones
BACKUP_KEEP = 30           # number of backup files kept
BACKUP_EVERY_HOURS = 20    # a new automatic backup is made if the last one is older
COLLECTION_RE = re.compile(r"^[a-z][a-z0-9_]{0,39}$")
RESERVED_NAMES = {"meta"}

log = logging.getLogger("alpha-crm")


# --------------------------------------------------------------------------
# Paths
# --------------------------------------------------------------------------
def resource_dir():
    """Folder holding the bundled files (works from source and from the .exe)."""
    return getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))


def default_data_dir():
    custom = os.environ.get("ALPHA_CRM_DATA")
    if custom:
        return custom
    if os.name == "nt":
        base = os.environ.get("APPDATA") or os.path.expanduser("~")
        return os.path.join(base, APP_NAME)
    return os.path.join(os.path.expanduser("~"), ".alpha-crm")


def setup_logging(data_dir):
    os.makedirs(data_dir, exist_ok=True)
    handler = RotatingFileHandler(
        os.path.join(data_dir, "app.log"), maxBytes=1_000_000, backupCount=3, encoding="utf-8"
    )
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
    log.setLevel(logging.INFO)
    log.addHandler(handler)
    logging.getLogger("werkzeug").setLevel(logging.WARNING)


# --------------------------------------------------------------------------
# Errors
# --------------------------------------------------------------------------
class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message


def _is_int(v):
    return isinstance(v, int) and not isinstance(v, bool)


# --------------------------------------------------------------------------
# Database
# --------------------------------------------------------------------------
class Store:
    """
    One SQLite table per collection (clients, produits, documents, ...):
        id TEXT PRIMARY KEY, seq INTEGER (display order), data TEXT (the record, JSON)
    plus a small `meta` table (company, TIMBRE, revision counter).
    """

    def __init__(self, data_dir):
        self.dir = data_dir
        self.db_path = os.path.join(data_dir, "crm.db")
        self.backup_dir = os.path.join(data_dir, "backups")
        self.lock = threading.Lock()
        os.makedirs(self.backup_dir, exist_ok=True)
        self._ensure_healthy()
        conn = self.connect()
        try:
            conn.execute("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
        finally:
            conn.close()

    # -- connection ---------------------------------------------------------
    def connect(self):
        conn = sqlite3.connect(self.db_path, timeout=30, isolation_level=None)  # we manage transactions
        conn.execute("PRAGMA busy_timeout=30000")
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA synchronous=FULL")  # survive a power cut
        return conn

    # -- integrity / recovery ----------------------------------------------
    def _ensure_healthy(self):
        if not os.path.exists(self.db_path):
            return
        ok = False
        try:
            c = sqlite3.connect(self.db_path, timeout=30)
            try:
                row = c.execute("PRAGMA quick_check").fetchone()
                ok = bool(row) and row[0] == "ok"
            finally:
                c.close()
        except sqlite3.DatabaseError as e:
            log.error("Database check failed: %s", e)
        if ok:
            return
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        bad = os.path.join(self.dir, "crm.corrupt-%s.db" % stamp)
        log.error("Database is corrupted, moving it to %s", bad)
        shutil.move(self.db_path, bad)
        for ext in ("-wal", "-shm"):
            try:
                os.remove(self.db_path + ext)
            except OSError:
                pass
        backups = self.list_backups()
        if backups:
            log.error("Restoring backup %s", backups[0])
            shutil.copy2(backups[0], self.db_path)
        else:
            log.error("No backup available, starting with an empty database")

    # -- backups ------------------------------------------------------------
    def list_backups(self):
        files = [
            os.path.join(self.backup_dir, f)
            for f in os.listdir(self.backup_dir)
            if f.startswith("crm-") and f.endswith(".db")
        ]
        return sorted(files, reverse=True)  # names start with a timestamp: newest first

    def backup(self, reason="auto"):
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        dest = os.path.join(self.backup_dir, "crm-%s-%s.db" % (stamp, reason))
        src = self.connect()
        dst = sqlite3.connect(dest)
        try:
            src.backup(dst)  # consistent copy even while the app is running
        finally:
            dst.close()
            src.close()
        for old in self.list_backups()[BACKUP_KEEP:]:
            try:
                os.remove(old)
            except OSError:
                pass
        log.info("Backup written: %s", dest)
        return dest

    def backup_if_due(self):
        if self.revision() == 0:
            return None  # nothing worth saving yet
        backups = self.list_backups()
        if backups and time.time() - os.path.getmtime(backups[0]) < BACKUP_EVERY_HOURS * 3600:
            return None
        return self.backup()

    # -- reads --------------------------------------------------------------
    def revision(self):
        conn = self.connect()
        try:
            return self._rev(conn)
        finally:
            conn.close()

    @staticmethod
    def _rev(conn):
        row = conn.execute("SELECT value FROM meta WHERE key='rev'").fetchone()
        return int(row[0]) if row else 0

    def get_state(self):
        conn = self.connect()
        try:
            meta = dict(conn.execute("SELECT key, value FROM meta").fetchall())
            rev = int(meta.get("rev", 0))
            db = {}
            tables = conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != 'meta'"
            ).fetchall()
            for (name,) in tables:
                rows = conn.execute('SELECT data FROM "%s" ORDER BY seq, rowid' % name).fetchall()
                db[name] = [json.loads(r[0]) for r in rows]
            return {
                "initialized": rev > 0,
                "rev": rev,
                "company": json.loads(meta.get("company", "{}")),
                "TIMBRE": json.loads(meta.get("TIMBRE", "0")),
                "db": db,
            }
        finally:
            conn.close()

    # -- writes -------------------------------------------------------------
    def save(self, payload):
        """
        payload = {
          "rev": <revision the client last saw>,
          "collections": { name: { "order": [ids...], "upsert": [records changed/new] } },
          "company": {...}   (optional)
          "TIMBRE": number   (optional)
        }
        Everything is applied in ONE transaction: all or nothing.
        """
        if not isinstance(payload, dict):
            raise ApiError(400, "Invalid payload.")
        base_rev = payload.get("rev")
        if not _is_int(base_rev):
            raise ApiError(400, "Missing revision.")
        cols = payload.get("collections", {})
        if not isinstance(cols, dict):
            raise ApiError(400, "Invalid collections.")
        company = payload.get("company")
        if company is not None and not isinstance(company, dict):
            raise ApiError(400, "Invalid company.")
        timbre = payload.get("TIMBRE")
        if timbre is not None and (isinstance(timbre, bool) or not isinstance(timbre, (int, float))):
            raise ApiError(400, "Invalid TIMBRE.")

        with self.lock:
            conn = self.connect()
            try:
                conn.execute("BEGIN IMMEDIATE")
                try:
                    current = self._rev(conn)
                    if base_rev != current:
                        raise ApiError(
                            409, "The data was changed from another window. Reload the page."
                        )
                    for name, spec in cols.items():
                        self._apply_collection(conn, name, spec)
                    if company is not None:
                        self._set_meta(conn, "company", json.dumps(company, ensure_ascii=False))
                    if timbre is not None:
                        self._set_meta(conn, "TIMBRE", json.dumps(timbre))
                    new_rev = current + 1
                    self._set_meta(conn, "rev", str(new_rev))
                    conn.execute("COMMIT")
                    return new_rev
                except BaseException:
                    try:
                        conn.execute("ROLLBACK")
                    except sqlite3.Error:
                        pass
                    raise
            finally:
                conn.close()

    @staticmethod
    def _set_meta(conn, key, value):
        conn.execute(
            "INSERT INTO meta(key, value) VALUES(?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            (key, value),
        )

    @staticmethod
    def _apply_collection(conn, name, spec):
        if not isinstance(name, str) or not COLLECTION_RE.match(name) or name in RESERVED_NAMES:
            raise ApiError(400, "Invalid collection name: %r" % (name,))
        if not isinstance(spec, dict):
            raise ApiError(400, "Invalid collection data for %s." % name)
        order = spec.get("order")
        upsert = spec.get("upsert", [])
        if not isinstance(order, list) or not all(isinstance(i, str) and i for i in order):
            raise ApiError(400, "Invalid order list for %s." % name)
        if len(set(order)) != len(order):
            raise ApiError(400, "Duplicate ids in %s." % name)
        if not isinstance(upsert, list):
            raise ApiError(400, "Invalid upsert list for %s." % name)

        order_set = set(order)
        records = []
        for rec in upsert:
            if not isinstance(rec, dict) or not isinstance(rec.get("id"), str) or not rec["id"]:
                raise ApiError(400, "A record in %s has no valid id." % name)
            if rec["id"] not in order_set:
                raise ApiError(400, "Record %s is not in the order list of %s." % (rec["id"], name))
            records.append(rec)

        table = '"%s"' % name  # safe: validated by COLLECTION_RE
        conn.execute(
            "CREATE TABLE IF NOT EXISTS %s (id TEXT PRIMARY KEY, seq INTEGER NOT NULL, data TEXT NOT NULL)" % table
        )
        existing = dict(conn.execute("SELECT id, seq FROM %s" % table).fetchall())
        position = {rid: i for i, rid in enumerate(order)}

        # deletions
        gone = [(rid,) for rid in existing if rid not in order_set]
        if gone:
            conn.executemany("DELETE FROM %s WHERE id=?" % table, gone)

        # inserts / updates
        sent = set()
        for rec in records:
            conn.execute(
                "INSERT INTO %s(id, seq, data) VALUES(?, ?, ?) "
                "ON CONFLICT(id) DO UPDATE SET seq=excluded.seq, data=excluded.data" % table,
                (rec["id"], position[rec["id"]], json.dumps(rec, ensure_ascii=False, separators=(",", ":"))),
            )
            sent.add(rec["id"])

        # every id in `order` must exist now
        for rid in order:
            if rid not in sent and rid not in existing:
                raise ApiError(400, "Unknown record %s in %s." % (rid, name))

        # pure re-ordering of untouched rows
        moved = [(position[rid], rid) for rid in order if rid in existing and rid not in sent and existing[rid] != position[rid]]
        if moved:
            conn.executemany("UPDATE %s SET seq=? WHERE id=?" % table, moved)


# --------------------------------------------------------------------------
# Web app
# --------------------------------------------------------------------------
ALLOWED_HOSTS = {"127.0.0.1", "localhost"}


def create_app(store, dev=False, static_root=None):
    static_root = static_root or os.path.join(resource_dir(), "static")
    app = Flask(__name__, static_folder=None)
    app.config["MAX_CONTENT_LENGTH"] = 256 * 1024 * 1024  # signature/stamp images are inlined in documents

    @app.before_request
    def guard():
        # Blocks DNS-rebinding and cross-site requests coming from web pages the user visits.
        host = (request.host or "").rsplit(":", 1)[0].strip("[]").lower()
        if host not in ALLOWED_HOSTS:
            raise ApiError(403, "Forbidden host.")
        origin = request.headers.get("Origin")
        if origin and (urlparse(origin).hostname or "") not in ALLOWED_HOSTS:
            raise ApiError(403, "Forbidden origin.")
        if request.method not in ("GET", "HEAD", "OPTIONS") and not request.is_json:
            raise ApiError(415, "JSON body required.")

    @app.after_request
    def no_cache(resp):
        resp.headers["Cache-Control"] = "no-store" if request.path.startswith("/api/") else "no-cache"
        return resp

    @app.errorhandler(ApiError)
    def on_api_error(e):
        return jsonify(error=e.message), e.status

    @app.errorhandler(HTTPException)
    def on_http_error(e):
        return jsonify(error=e.description), e.code

    @app.errorhandler(Exception)
    def on_error(e):
        log.exception("Unhandled error")
        return jsonify(error="Internal server error."), 500

    @app.get("/api/ping")
    def ping():
        return jsonify(app=APP_ID, ok=True)

    @app.get("/api/state")
    def state():
        s = store.get_state()
        s["dev"] = bool(dev)
        return jsonify(s)

    @app.post("/api/save")
    def save():
        payload = request.get_json(silent=True)
        rev = store.save(payload)
        return jsonify(ok=True, rev=rev)

    @app.get("/")
    def index():
        return send_from_directory(static_root, "index.html")

    @app.get("/<path:path>")
    def files(path):
        if path.startswith("api/"):
            raise ApiError(404, "Not found.")
        return send_from_directory(static_root, path)

    return app


# --------------------------------------------------------------------------
# Process management
# --------------------------------------------------------------------------
class _Server(ThreadedWSGIServer):
    # On Windows, SO_REUSEADDR lets a second program bind a port that is already
    # listening, which would break the "one instance only" guarantee. Linux/macOS
    # need it for fast restarts and do not have that problem.
    allow_reuse_address = os.name != "nt"


def try_bind(delegate, port):
    """Return a bound server, or None if the port is not available.
    (Werkzeug prints a message and calls sys.exit() when the port is busy: swallow both.)"""
    try:
        with contextlib.redirect_stderr(io.StringIO()), contextlib.redirect_stdout(io.StringIO()):
            return _Server(HOST, port, delegate)
    except (OSError, SystemExit):
        return None


class _Delegate:
    """Lets us bind the port first (single-instance lock) and finish initialising after."""

    app = None

    def __call__(self, environ, start_response):
        if self.app is None:
            start_response("503 Service Unavailable", [("Content-Type", "text/plain")])
            return [b"Starting..."]
        return self.app(environ, start_response)


def is_ours(port):
    try:
        with urlopen("http://%s:%d/api/ping" % (HOST, port), timeout=0.7) as r:
            return json.loads(r.read().decode("utf-8")).get("app") == APP_ID
    except Exception:
        return False


def fatal(message):
    log.error(message)
    if os.name == "nt":
        try:
            import ctypes

            ctypes.windll.user32.MessageBoxW(0, message, "Alpha CRM", 0x10)
        except Exception:
            pass
    else:
        print(message, file=sys.stderr)


def backup_loop(store):
    while True:
        time.sleep(3600)
        try:
            store.backup_if_due()
        except Exception:
            log.exception("Scheduled backup failed")


def main(argv=None):
    ap = argparse.ArgumentParser(description="Alpha CRM local server")
    ap.add_argument("--port", type=int, default=DEFAULT_PORT)
    ap.add_argument("--no-browser", action="store_true", help="do not open the browser")
    ap.add_argument("--dev", action="store_true", help="demo data on first run + reset button")
    ap.add_argument("--data-dir", default=None)
    args = ap.parse_args(argv)

    dev = args.dev or os.environ.get("ALPHA_CRM_DEV") == "1"
    data_dir = args.data_dir or default_data_dir()
    setup_logging(data_dir)

    # 1) Bind the port first: this is the single-instance lock.
    delegate = _Delegate()
    server = None
    port = None
    for p in range(args.port, args.port + PORT_TRIES):
        server = try_bind(delegate, p)
        if server is not None:
            port = p
            break
        if is_ours(p):
            log.info("Already running on port %d, opening the browser.", p)
            if not args.no_browser:
                webbrowser.open("http://%s:%d/" % (HOST, p))
            return 0
    if server is None:
        fatal("Alpha CRM cannot start: ports %d-%d are in use by other programs." % (args.port, args.port + PORT_TRIES - 1))
        return 1

    # 2) Open the database (restores the latest backup if it is corrupted).
    try:
        store = Store(data_dir)
        store.backup_if_due()
        delegate.app = create_app(store, dev=dev)
    except Exception as e:
        log.exception("Startup failure")
        fatal("Alpha CRM cannot open its database:\n%s\n\nFolder: %s" % (e, data_dir))
        return 1

    threading.Thread(target=backup_loop, args=(store,), daemon=True).start()
    url = "http://%s:%d/" % (HOST, port)
    log.info("Alpha CRM started on %s (data: %s, dev=%s)", url, data_dir, dev)
    if not args.no_browser:
        threading.Timer(0.3, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
