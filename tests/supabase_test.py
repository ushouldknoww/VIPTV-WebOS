#!/usr/bin/env python3
"""Checks supabase/viptv_sync.sql on a real PostgreSQL (16 or newer).

Usage: PGHOST=... PGPORT=... PGUSER=postgres python3 tests/supabase_test.py
A database named viptv_test is created again at every run. tests/supabase/setup.sql
imitates Supabase (roles anon/authenticated, auth.users, auth.uid() from the JWT setting).
"""
import os, pathlib, subprocess, sys

# Windows consoles default to a legacy code page that cannot print '−' or '›'.
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    sys.stderr.reconfigure(encoding='utf-8', errors='replace')

ROOT = pathlib.Path(__file__).resolve().parent.parent
DB = 'viptv_test'


def psql(db, *args, **kw):
    return subprocess.run(['psql', '-X', '-q', '-A', '-t', '-d', db] + list(args), capture_output=True, text=True, **kw)


r = psql('postgres', '-c', 'drop database if exists ' + DB, '-c', 'create database ' + DB)
if r.returncode:
    sys.exit('PostgreSQL not reachable: ' + r.stderr.strip())
out = []
for f in ('tests/supabase/setup.sql', 'supabase/viptv_sync.sql', 'tests/supabase/test.sql'):
    r = psql(DB, '-f', str(ROOT / f))
    out += [l for l in (r.stdout + r.stderr).splitlines() if l.strip() and 'NOTICE' not in l and 'CONTEXT' not in l and not l.startswith('PL/pgSQL')]
psql('postgres', '-c', 'drop database ' + DB)
text = '\n'.join(out)

CHECKS = [
    ('A late, older position does not overwrite the newer one', '[600, 1000]'),
    ('Times in the future are clamped to the server clock', '\nt\n'),
    ('Watched mark merged into the same item, title kept', 'Film|2000'),
    ('Second TV signed in with the same account: own token, same rows', '\n1\ndevices=2\n'),
    ('Revoked device refused', 'ERROR:  invalid device'),
    ('No direct access to the tables', 'ERROR:  permission denied for table viptv_items'),
    ('Device registration only after signing in', 'ERROR:  not signed in'),
    ('Only films and episodes accepted (no live channels)', 'ERROR:  invalid item'),
    ('Linking functions of the earlier version removed', 'ERROR:  function public.viptv_link_start(unknown) does not exist'),
]
failed = 0
for name, needle in CHECKS:
    if needle in '\n' + text + '\n':
        print('PASS', name)
    else:
        failed += 1
        print('FAIL', name)
unexpected = [l for l in out if l.startswith('psql:') and 'ERROR' in l and not any(n.strip() in l for _, n in CHECKS if 'ERROR' in n)]
for l in unexpected:
    failed += 1
    print('FAIL unexpected:', l)
if failed:
    print(text)
    sys.exit(1)
print('TOTAL %d database checks passed' % len(CHECKS))
