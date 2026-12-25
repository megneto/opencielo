#!/bin/sh
# Run on the destination Linux host in a private deployment directory.
set -eu
cd "$(dirname "$0")"
umask 077
docker compose version >/dev/null
if [ ! -e .env ]; then
  pass=$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')
  test "${#pass}" -eq 48
  sed "s/^TEAM_PASSWORD=.*/TEAM_PASSWORD=$pass/" .env.example > .env
  echo "Created .env with a random TEAM_PASSWORD. Keep it private."
fi
chmod 600 .env
docker compose config -q
if [ "$#" -gt 0 ]; then
  test "$#" -eq 1 && test -s "$1" || { echo 'Expected one valid backup file'; exit 1; }
  docker compose build opencielo
  # Never overwrite an existing database. Check the uploaded snapshot in a
  # temporary directory before exposing it to the application.
  docker compose run --rm -T --no-deps opencielo node -e '
    const fs=require("node:fs"), {DatabaseSync}=require("node:sqlite")
    const target="/app/data/opencielo.sqlite", file="/tmp/restore.sqlite"
    fs.writeFileSync(file,fs.readFileSync(0),{flag:"wx",mode:0o600})
    const db=new DatabaseSync(file,{readOnly:true})
    if(db.prepare("pragma quick_check").get().quick_check!=="ok")throw Error("Invalid backup")
    for(const t of ["wallets","events","rules","jobs","cursors"])db.prepare("SELECT 1 FROM "+t+" LIMIT 1").get()
    db.close()
    fs.copyFileSync(file,target,fs.constants.COPYFILE_EXCL)
    console.log("Restored snapshot into a fresh volume")
  ' < "$1"
fi
docker compose up -d --build --wait --wait-timeout 90
echo "opencielo ready. Use an SSH tunnel to the host on 127.0.0.1:4317."
