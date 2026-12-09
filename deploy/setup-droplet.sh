#!/usr/bin/env bash
# deploy/setup-droplet.sh: sets the droplet up to serve this site at tea-osrs.com, as root (one SSH
# login). Safe to run again; rerun after changing battleships.caddy or battleships-release.sh.
#
#   deploy/setup-droplet.sh [path to the deploy key's .pub]   (default ~/.ssh/battleships-deploy.pub)
#
# On the droplet it:
# - makes the user battleships-deploy, owner of /srv/battleships (releases/, and the site and
#   previous links)
# - installs deploy/battleships-release.sh as /usr/local/bin/battleships-release and lets the deploy
#   key run that command only (GitHub Actions deploys with it, see .github/workflows/deploy.yml)
# - once a release is live, installs deploy/battleships.caddy as /etc/caddy/battleships.caddy and
#   imports it from the Caddyfile in place of Tweetea's block, which served the same domain. Until
#   then it leaves Caddy alone, so tea-osrs.com never points at an empty folder: deploy once, then
#   run this again. The droplet serves other sites (the Tweety API, Entrana, the hub), so the whole
#   config is validated first, put back as it was if that fails, and Caddy is only reloaded, never
#   restarted. Tweetea's files stay in /srv/tweetea.
set -euo pipefail
: "${BATTLESHIPS_HOST:=root@161.35.173.209}"
# The root key tea-hub deploys with (its public half in the droplet's /root/.ssh/authorized_keys);
# BATTLESHIPS_KEY overrides it.
: "${BATTLESHIPS_KEY:=$HOME/.ssh/tea_hub_deploy}"
SSH_OPTS=(-o BatchMode=yes -o IdentitiesOnly=yes -i "$BATTLESHIPS_KEY")
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
pub="${1:-$HOME/.ssh/battleships-deploy.pub}"
[[ -f "$pub" ]] || { echo "no deploy key at $pub (ssh-keygen -t ed25519 -N '' -f ~/.ssh/battleships-deploy)" >&2; exit 1; }
key="$(cat "$pub")"
[[ "$key" =~ ^ssh-ed25519\ [A-Za-z0-9+/=]+(\ .*)?$ ]] || { echo "$pub is not an ed25519 public key" >&2; exit 1; }

# The files travel inside the remote script, so there is only the one login.
{
  echo 'set -euo pipefail'
  printf 'key=%q\n' "$key"
  echo "cat > /tmp/battleships-release <<'BATTLESHIPS_RELEASE_EOF'"
  cat "$here/battleships-release.sh"
  echo 'BATTLESHIPS_RELEASE_EOF'
  echo "cat > /tmp/battleships.caddy <<'BATTLESHIPS_CADDY_EOF'"
  cat "$here/battleships.caddy"
  echo 'BATTLESHIPS_CADDY_EOF'
  cat <<'EOF'
id battleships-deploy >/dev/null 2>&1 || useradd --system --create-home --shell /bin/bash battleships-deploy
mkdir -p /srv/battleships/releases
chown -R battleships-deploy:battleships-deploy /srv/battleships
chmod 755 /srv/battleships /srv/battleships/releases
install -o root -g root -m 755 /tmp/battleships-release /usr/local/bin/battleships-release
rm /tmp/battleships-release
home="$(getent passwd battleships-deploy | cut -d: -f6)"
install -d -o battleships-deploy -g battleships-deploy -m 700 "$home/.ssh"
echo "restrict,command=\"/usr/local/bin/battleships-release\" $key" > "$home/.ssh/authorized_keys"
chown battleships-deploy:battleships-deploy "$home/.ssh/authorized_keys"
chmod 600 "$home/.ssh/authorized_keys"
echo "deploy user ready: battleships-deploy may only run battleships-release"

if [[ ! -e /srv/battleships/site ]]; then
  rm /tmp/battleships.caddy
  echo "no release is live yet, so Caddy is unchanged: deploy from GitHub Actions, then run this again"
  exit 0
fi

cd /etc/caddy
install -o root -g caddy -m 644 /tmp/battleships.caddy battleships.caddy.new
rm /tmp/battleships.caddy
backup="Caddyfile.bak-$(date -u +%Y%m%dT%H%M%SZ)"
cp Caddyfile "$backup"
# Tweetea's block claims tea-osrs.com too, so it has to go for this one to load.
sed -i '/^import tweetea\.caddy$/d' Caddyfile
grep -qx "import battleships.caddy" Caddyfile || printf '\nimport battleships.caddy\n' >> Caddyfile
if [[ -f battleships.caddy ]]; then cp battleships.caddy battleships.caddy.old; fi
mv battleships.caddy.new battleships.caddy
if ! caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null; then
  if [[ -f battleships.caddy.old ]]; then mv battleships.caddy.old battleships.caddy; else rm battleships.caddy; fi
  cp "$backup" Caddyfile
  echo "the Caddy block did not validate: the Caddyfile and the block are as they were" >&2
  exit 1
fi
rm -f battleships.caddy.old
if cmp -s "$backup" Caddyfile; then rm "$backup"; fi
systemctl reload caddy
echo "Caddy reloaded: tea-osrs.com serves Battleships"
EOF
} | ssh "${SSH_OPTS[@]}" "$BATTLESHIPS_HOST" 'bash -s'
