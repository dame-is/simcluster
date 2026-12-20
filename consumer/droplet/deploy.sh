#!/usr/bin/env bash
# Put a commit of the consumer live on the droplet. consumer/README.md, "Deploying", has the steps.
#
#   /opt/simcluster-deploy/deploy.sh                  # the tip of main
#   /opt/simcluster-deploy/deploy.sh <commit>         # a commit: a rollback, or a branch to try
#   FORCE=1 /opt/simcluster-deploy/deploy.sh          # restart even if its code didn't change
#   /opt/simcluster-deploy/deploy.sh applied 003_x.sql   # note that a migration has been applied
#
# GitHub Actions runs it for each push to main that touches the consumer
# (.github/workflows/consumer.yml, through ci-deploy.sh), once the tests have passed there.
#
# What it does:
#  1. Stops, changing nothing, if the commit has a migration nobody has said is applied, or a
#     systemd unit that isn't the one installed. Both are put in place by hand.
#  2. Moves the checkout to the commit. If the consumer's code is the same, that is all.
#  3. Restarts the service, and waits until it has started, written to Supabase and moved its
#     cursor. If it doesn't, goes back to the commit that was running.
#  4. Writes the saved graph's communities again if the graph, or how they are worked out, changed.
#
# This file runs as root, so the droplet has a copy of its own, owned by root, that is only
# replaced by hand: a push to main can change what runs as the user simcluster, and nothing else.
# Everything from the repository, git included, runs as that user.
set -euo pipefail

APP=/opt/simcluster          # the checkout, with consumer/.env in it; owned by simcluster
STATE=/opt/simcluster-deploy # this script, what it remembers and its log; owned by root
NODE=/opt/node22/bin/node
UNIT=simcluster-consumer
UNIT_FILE=/etc/systemd/system/$UNIT.service
WAIT_S=180
# What the running consumer is made of: a change here restarts it.
CODE=(consumer/main.ts consumer/lib ':!*.test.ts')
# What the accounts' communities come from: a change here seeds them again.
SEEDS=(static/graph/simcluster.json src/lib/map/networkCommunities.ts consumer/lib/seed.ts)

as() { runuser -u simcluster -- env -i HOME="$APP" PATH=/usr/bin:/bin LANG=C.UTF-8 "$@"; }
repo() { as git -C "$APP" "$@"; }
consumer() { as "$NODE" --env-file=consumer/.env consumer/main.ts "$@"; }

sha='' running=''
record() { echo "$(date -u +%FT%TZ) ${running:0:12}->${sha:0:12} $1" >>"$STATE/deploys.log"; }
# The "::error" form shows as an annotation on the GitHub Actions run.
fail() {
	echo "::error title=$1::$2"
	exit 1
}

# When the running consumer started (ms) and its cursor (µs), as Supabase has them. The code that
# prints them comes from the repository and bash works out what it compares, so only digits pass.
read_status() {
	local out
	out=$(consumer status 2>/dev/null | as "$NODE" -e '
		let s = "";
		process.stdin.on("data", (d) => (s += d)).on("end", () => {
			const { status } = JSON.parse(s);
			console.log(Date.parse(status.started_at) || 0, status.cursor_us ?? 0);
		});' 2>/dev/null) || return 1
	[[ $out =~ ^[0-9]+\ [0-9]+$ ]] || return 1
	echo "$out"
}

# Whether the service came up after a restart: it has said it started since $1, and then one
# process has both stayed up and moved the cursor, so reading and writing both work.
healthy() {
	local pid='' first=0 now started cursor i
	for ((i = 0; i < WAIT_S; i += 5)); do
		sleep 5
		now=$(systemctl show -P MainPID "$UNIT")
		read -r started cursor < <(read_status || echo '0 0')
		if [[ $now == 0 || $started -le $1 ]]; then
			pid=''
		elif [[ $now != "$pid" ]]; then
			pid=$now first=$cursor
		elif [[ $cursor -gt $first ]]; then
			return 0
		fi
	done
	return 1
}

checkout() {
	repo checkout --quiet -B main "$1"
	repo branch --quiet --set-upstream-to=origin/main main
}

seed_if_changed() {
	local now
	now=$(repo ls-tree "$sha" -- "${SEEDS[@]}" | sha256sum | cut -d' ' -f1)
	if [[ $now == "$(cat "$STATE/seeded" 2>/dev/null || true)" ]]; then return 0; fi
	echo "== the saved graph changed: writing its communities again"
	if ! consumer seed; then
		record seed-failed
		fail 'Seed failed' "The consumer is on ${sha:0:12}, but its accounts still have their old communities. Run the deploy again to retry."
	fi
	echo "$now" >"$STATE/seeded"
}

main() {
	cd "$APP"
	exec 9>"$STATE/lock"
	flock -w 900 9 || fail 'Busy' 'Another deploy has been running for 15 minutes.'
	repo fetch --quiet origin
	touch "$STATE/applied"

	if [[ ${1:-} == applied ]]; then
		[[ ${2:-} =~ ^[0-9]{3}_[a-z0-9_]+\.sql$ ]] || fail 'Not a migration' 'Name one file, such as 003_x.sql.'
		repo cat-file -e "origin/main:consumer/sql/$2" 2>/dev/null || fail 'Not a migration' "main has no consumer/sql/$2."
		grep -qxF "$2" "$STATE/applied" || echo "$2" >>"$STATE/applied"
		echo "== noted: $2 has been applied"
		return 0
	fi

	sha=$(repo rev-parse --verify --quiet "${1:-origin/main}^{commit}") || fail 'No such commit' "${1:-origin/main}"
	if [[ -n ${ONLY_MAIN:-} ]]; then
		repo merge-base --is-ancestor "$sha" origin/main || fail 'Refused' "${sha:0:12} is not on main."
	fi
	repo cat-file -e "$sha:consumer/main.ts" 2>/dev/null || fail 'No consumer' "${sha:0:12} is from before the consumer."
	running=$(cat "$STATE/running" 2>/dev/null || repo rev-parse HEAD)
	echo "== ${running:0:12} -> ${sha:0:12}"

	local files pending='' m
	files=$(repo ls-tree --name-only "$sha" consumer/sql/)
	while IFS= read -r m; do
		m=${m#consumer/sql/}
		[[ $m =~ ^[0-9]{3}_.*\.sql$ ]] || continue
		grep -qxF "$m" "$STATE/applied" || pending+="${pending:+, }$m"
	done <<<"$files"
	if [[ -n $pending ]]; then
		record "held: $pending"
		fail 'Migration needed' "Nothing was deployed. Apply $pending (consumer/sql/) in Supabase, then run this workflow by hand with the file's name under \"migration\"."
	fi
	if ! repo show "$sha:consumer/$UNIT.service" | cmp -s - "$UNIT_FILE"; then
		record 'held: unit'
		fail 'Unit changed' "Nothing was deployed. consumer/$UNIT.service is not the one installed. Read it, copy it to /etc/systemd/system/ on the droplet, run systemctl daemon-reload, then deploy again."
	fi
	if [[ -n $(repo status --porcelain --untracked-files=no) ]]; then
		record 'held: edited'
		fail 'Edited on the droplet' "Nothing was deployed. $APP has changes that are not in git."
	fi
	if ! repo show "$sha:consumer/droplet/deploy.sh" 2>/dev/null | cmp -s - "$STATE/deploy.sh"; then
		echo "== note: this commit's consumer/droplet/deploy.sh is not the copy installed here, which was used"
	fi

	if [[ -z ${FORCE:-} ]] && repo diff --quiet "$running" "$sha" -- "${CODE[@]}"; then
		checkout "$sha"
		echo "$sha" >"$STATE/running"
		echo "== the consumer's code is the same: no restart"
		seed_if_changed
		record unchanged
		return 0
	fi
	repo --no-pager diff --stat "$running" "$sha" -- "${CODE[@]}" || true

	# Restart=always keeps it from being inactive unless somebody stopped it.
	if [[ $(systemctl is-active "$UNIT" || true) == inactive ]]; then
		checkout "$sha"
		echo "$sha" >"$STATE/running"
		record stopped
		echo "::warning title=Consumer is stopped::Its code is now ${sha:0:12}, but somebody stopped the service, so it was left stopped."
		return 0
	fi

	local before
	before=$(read_status) || {
		record 'held: supabase'
		fail 'No answer from Supabase' "Nothing was deployed: the consumer's status can't be read, so a restart couldn't be checked."
	}
	before=${before%% *}

	checkout "$sha"
	echo "== restarting on ${sha:0:12}"
	systemctl restart "$UNIT"
	if healthy "$before"; then
		echo "$sha" >"$STATE/running"
		echo "== healthy: it started, and its cursor is moving"
		seed_if_changed
		record ok
		return 0
	fi

	# Its log names accounts, so it stays on the droplet.
	echo "!! not healthy after ${WAIT_S}s. On the droplet: journalctl -u $UNIT -n 50"
	if [[ $running == "$sha" ]]; then
		record unhealthy
		fail 'Not healthy' "${sha:0:12} was already the commit running, so there is nothing to go back to."
	fi
	echo "== going back to ${running:0:12}"
	checkout "$running"
	systemctl restart "$UNIT"
	if healthy "$before"; then
		record rolled-back
		fail 'Rolled back' "${sha:0:12} didn't come up healthy. The consumer is running ${running:0:12} again."
	fi
	record rolled-back-unhealthy
	fail 'Consumer is down' "${sha:0:12} didn't come up healthy, and neither did ${running:0:12} after it. Something outside the code may be wrong."
}

main "$@"
