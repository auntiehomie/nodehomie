#!/usr/bin/env bash
# Finds which part of the public API path fails: the node itself, Tailscale
# Funnel, or the public address in front of it. It also asks for one account's
# notifications, which can fail while /v1/info still answers. Read-only: it only
# makes GET requests, and writes its own logs. NodeHomie's Uptime tab shows them.
#
#   bash apicheck.sh install   test once, then run from cron every minute
#   bash apicheck.sh show      list failures and sample counts
#   bash apicheck.sh once      take one sample now
#   bash apicheck.sh remove    take it back out of cron (logs stay)
set -u

LOCAL_URL=${LOCAL_URL:-http://127.0.0.1:3381/v1/info}
PUBLIC_URL=${PUBLIC_URL:-https://rpc.homiehouse.xyz/v1/info}
# The same API through the relay server instead of Funnel, recorded for comparison
# only: it never changes the verdict. Empty turns it off.
DIRECT_URL=${DIRECT_URL-http://45.55.104.71:3381/v1/info}
# Asks NodeHomie's Vercel function to test both routes from Vercel's side, once a
# minute, because home checks can miss failures there. Recorded for comparison
# only. Empty turns it off.
VERCEL_CHECK_URL=${VERCEL_CHECK_URL-https://nodehomie.vercel.app/api/path-check}
# Any account with activity works. Empty turns the notifications checks off.
NOTIF_FID=${NOTIF_FID-3}
NOTIF_PATH="/v2/farcaster/notifications?fid=$NOTIF_FID&limit=25"
FUNNEL_URL=${FUNNEL_URL:-}          # empty: built from this machine's Tailscale name
FUNNEL_PORT=${FUNNEL_PORT:-8443}
# Tailscale's own DNS points this name back at this machine, which would skip
# Funnel. Asking a public resolver makes the request go through the relay.
DOH_URL=${DOH_URL-https://1.1.1.1/dns-query}
NET_URL=${NET_URL:-https://1.1.1.1/cdn-cgi/trace}
KEEP_DAYS=14

SELF=$(readlink -f "$0")
LOG_DIR=${LOG_DIR:-$(dirname "$SELF")/apicheck-logs}
mkdir -p "$LOG_DIR" || exit 1

# Prints: <http code>/<curl exit code>/<seconds>/<ip>/<vercel error>
probe() {
  local url=$1; shift
  local out rc
  out=$(curl -s -o /dev/null -m 10 -w '%{http_code} %{time_total} %{remote_ip} %header{x-vercel-error}' "$@" "$url" 2>/dev/null)
  rc=$?
  local code secs ip verr
  read -r code secs ip verr <<<"$out"
  echo "${code:-000}/$rc/${secs:-0}/${ip:--}/${verr:--}"
}

ok() { [[ $1 == 200/0/* ]]; }

sample() {  # sample [vercel]: also ask for the Vercel-side test
  local tmp funnel=$FUNNEL_URL name l f p nl=- np=- d=- v= net=- verdict
  if [[ -z $funnel ]]; then
    name=$(timeout 5 tailscale status --json 2>/dev/null |
      python3 -c 'import json,sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))' 2>/dev/null)
    [[ -n $name ]] && funnel="https://$name:$FUNNEL_PORT/v1/info"
  fi
  tmp=$(mktemp -d) || return 1
  local start
  start=$(date +%s)
  # All three at the same moment, so a short blip hits every part it affects.
  probe "$LOCAL_URL" >"$tmp/l" &
  if [[ -n $funnel ]]; then
    probe "$funnel" -4 ${DOH_URL:+--doh-url "$DOH_URL"} >"$tmp/f" &
  else
    echo "000/no-tailscale-name/0/-/-" >"$tmp/f"
  fi
  probe "$PUBLIC_URL" >"$tmp/p" &
  [[ -n $DIRECT_URL ]] && probe "$DIRECT_URL" >"$tmp/d" &
  [[ ${1:-} == vercel && -n $VERCEL_CHECK_URL ]] && curl -s -m 15 "$VERCEL_CHECK_URL" >"$tmp/v" 2>/dev/null &
  if [[ -n $NOTIF_FID ]]; then
    probe "${LOCAL_URL%/v1/info}$NOTIF_PATH" >"$tmp/nl" &
    probe "${PUBLIC_URL%/v1/info}$NOTIF_PATH" >"$tmp/np" &
  fi
  wait
  l=$(<"$tmp/l"); f=$(<"$tmp/f"); p=$(<"$tmp/p")
  [[ -n $NOTIF_FID ]] && { nl=$(<"$tmp/nl"); np=$(<"$tmp/np"); }
  [[ -n $DIRECT_URL ]] && d=$(<"$tmp/d")
  # Only a well-formed answer goes into the log.
  [[ -s $tmp/v ]] && v=$(grep -oEm1 '^vercel_public=[0-9]{3}/[0-9]+/[0-9.]+/-/- vercel_direct=[0-9]{3}/[0-9]+/[0-9.]+/-/-$' "$tmp/v")
  rm -r "$tmp"

  if ok "$l" && ok "$f" && ok "$p"; then
    # The basic check is fine everywhere, so any failure left is notifications only.
    if [[ -z $NOTIF_FID ]]; then verdict=OK
    elif ! ok "$nl"; then verdict=NOTIF_NODE
    elif ! ok "$np"; then verdict=NOTIF_PATH
    else verdict=OK
    fi
  elif ! ok "$l"; then
    verdict=NODE
  else
    # The node is fine, so check that home internet is too before blaming others.
    if curl -s -o /dev/null -m 5 "$NET_URL"; then net=up; else net=down; fi
    if [[ $net == down ]]; then verdict=INTERNET
    elif ! ok "$f"; then verdict=FUNNEL
    else verdict=PUBLIC
    fi
  fi
  echo "$(date -u -d "@$start" '+%m-%d %H:%M:%S') UTC ($(date -d "@$start" '+%H:%M:%S %Z')) $verdict node=$l funnel=$f public=$p internet=$net notif_node=$nl notif_public=$np direct=$d${v:+ $v}" |
    tee -a "$LOG_DIR/$(date -u -d "@$start" +%F).log"
}

run() {
  exec 9>"$LOG_DIR/.lock"
  flock -n 9 || exit 0
  # Three samples a minute, because the blips can be shorter than a minute.
  local i
  for i in 1 2 3; do
    if [[ $i == 1 ]]; then sample vercel; else sample; fi >/dev/null 9>&-
    [[ $i -lt 3 ]] && sleep $((20 - $(date +%s) % 20)) 9>&-
  done
  find "$LOG_DIR" -maxdepth 1 -name '20??-??-??.log' -mtime +"$KEEP_DAYS" -delete
}

show() {
  local files=("$LOG_DIR"/20??-??-??.log)
  [[ -e ${files[0]} ]] || { echo "No samples yet."; return; }
  echo "Failures (last 40):"
  cat "${files[@]}" | grep -v ') OK ' | tail -40 || true
  echo "Samples per day:"
  local f
  for f in "${files[@]}"; do
    echo "$(basename "$f" .log): $(wc -l <"$f") taken, $(grep -vc ') OK ' "$f") failed"
  done
}

without_me() { crontab -l 2>/dev/null | grep -vF "# nodehomie-apicheck"; }

case ${1:-} in
  install)
    sample
    { without_me; echo "* * * * * /bin/bash '$SELF' run # nodehomie-apicheck"; } | crontab - &&
      echo "Installed. It runs every minute."
    ;;
  remove) without_me | crontab - && echo "Removed from cron. Logs are still in $LOG_DIR" ;;
  run) run ;;
  once) sample vercel ;;
  show) show ;;
  *) echo "Usage: bash $0 install|show|once|remove"; exit 1 ;;
esac
