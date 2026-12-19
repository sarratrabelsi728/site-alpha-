ALPHA CRM - local backend (Flask + SQLite)
==========================================

WHAT IT IS
  Your CRM front-end (static/) + a small backend (app.py) + a SQLite database.
  Everything runs on the customer's PC, offline, on http://127.0.0.1:48231/
  The customer installs once; afterwards the server starts by itself when Windows
  starts, and the desktop icon opens the CRM. Nothing else to run.

FOLDER
  app.py             backend (API + database + backups + serves the web app)
  static/            your web app (HTML/CSS/JS). Edit it here as before.
  tests/             automated tests
  run-dev.bat        run from source on YOUR pc, with demo data, separate data folder
  build.bat          builds the installer  ->  installer_output\AlphaCRM-Setup.exe
  installer.iss      installer definition (Inno Setup)

1) TRY IT ON YOUR PC
  Double-click run-dev.bat. The browser opens. First run loads the demo data and
  shows the "Reinitialiser les donnees" button (dev mode only).
  Your data is in .\dev-data\  (delete that folder to start from scratch).

2) BUILD THE INSTALLER  (once per version, on your PC, needs internet only here)
  Install once:  Python 3.11/3.12 64-bit (tick "Add to PATH")  and  Inno Setup 6 (free).
  Then double-click build.bat. It runs the tests, builds the app, builds the installer.
  Result:  installer_output\AlphaCRM-Setup.exe   <- this is what you give the customer.

3) ON THE CUSTOMER'S PC
  Run AlphaCRM-Setup.exe (no admin rights needed) -> Next, Next, Finish.
  Windows SmartScreen may say "unknown publisher" (the installer is not code-signed,
  which costs money). Click "More info" -> "Run anyway". Same for some antivirus.
  Then: double-click the "Alpha CRM" desktop icon. That's it. Works without internet.

DATA  (never touched by install / upgrade / uninstall)
  %APPDATA%\AlphaCRM\crm.db          the database (one file)
  %APPDATA%\AlphaCRM\backups\        automatic backups: at each start + every ~20 h, last 30 kept
  %APPDATA%\AlphaCRM\app.log         log file (look here if something is wrong)

  Customer mode starts with an EMPTY database (no demo data, no reset button).

  Manual backup:  close nothing, just copy crm.db (or a file from backups\) elsewhere.
  Restore:        stop the app (Task Manager -> end AlphaCRM.exe), replace crm.db with a
                  backup file renamed to crm.db, delete crm.db-wal / crm.db-shm if present,
                  start the app again.
  If crm.db is ever found corrupted at startup, it is set aside as crm.corrupt-*.db and
  the latest backup is restored automatically.

UPDATING THE CUSTOMER
  Change the code, raise #define AppVersion in installer.iss, run build.bat, send the new
  AlphaCRM-Setup.exe. The customer runs it: the app is replaced, the data stays.
  (Keep the AppId GUID in installer.iss unchanged.)

HOW SAVING WORKS
  The pages still change CRM.db and call CRM.persist() exactly as before. store.js now
  sends only the records that changed to /api/save, which writes them in one SQLite
  transaction (all or nothing). If the server is unreachable the CRM shows a red banner,
  keeps the change in memory and retries every 3 seconds. If the CRM is open in two
  windows, the older one is blocked with a message instead of overwriting newer data.

TESTS
  python -m unittest discover -s tests -v               server tests (27)
  node tests/client_vs_server.js http://127.0.0.1:PORT dev    needs a server started with --dev
  node tests/client_vs_server.js http://127.0.0.1:PORT prod   needs a server on an EMPTY data dir

COMMAND LINE OPTIONS (app.py / AlphaCRM.exe)
  --no-browser   don't open the browser (used by the Windows startup entry)
  --dev          demo data on first run + reset button
  --port N       default 48231 (if busy, the next ones are tried automatically)
  --data-dir P   where crm.db lives

v9 : voir CRM0/README_MODIFICATIONS.txt (section « VERSION 9 »). Les fichiers de static/ et de CRM0/ sont synchronisés ;
la seule différence est le stockage (static = serveur local + SQLite, CRM0 = navigateur).
