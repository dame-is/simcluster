#!/usr/bin/env bash
# The only thing this repository's GitHub Actions key can do on the droplet.
#
# /root/.ssh/authorized_keys pins the key to this script (restrict,command="..."), so whatever the
# client asks to run, this runs instead, with the request in $SSH_ORIGINAL_COMMAND. It takes
# exactly "consumer <commit on main> [<migration that has been applied>]". The droplet fetches the
# commit from GitHub itself, so the key can put live what is already on main and nothing else.
#
# Like deploy.sh, the droplet has its own copy, owned by root and replaced only by hand.
set -euo pipefail

read -r service sha migration extra <<<"${SSH_ORIGINAL_COMMAND:-}" || true
refuse() {
	echo "refused: $1 (expected \"consumer <full sha on main> [<migration>.sql]\")" >&2
	exit 64
}
[[ ${service:-} == consumer ]] || refuse 'unknown service'
[[ ${sha:-} =~ ^[0-9a-f]{40}$ ]] || refuse 'the commit must be a full 40-character sha'
[[ -z ${extra:-} ]] || refuse 'too many arguments'
if [[ -n ${migration:-} ]]; then
	[[ $migration =~ ^[0-9]{3}_[a-z0-9_]+\.sql$ ]] || refuse 'that is not the name of a migration'
	/opt/simcluster-deploy/deploy.sh applied "$migration"
fi
ONLY_MAIN=1 exec /opt/simcluster-deploy/deploy.sh "$sha"
