#!/usr/bin/env bash
# Exercise the exact publishing script against a temporary, local-only Git server.
set -euo pipefail
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
export GIT_ALLOW_PROTOCOL=file GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null
export GIT_AUTHOR_NAME=Tests GIT_AUTHOR_EMAIL=test@example.invalid
export GIT_COMMITTER_NAME=$GIT_AUTHOR_NAME GIT_COMMITTER_EMAIL=$GIT_AUTHOR_EMAIL
publish="$PWD/scripts/publish_branch.sh"
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
cd "$scratch"
remote="$PWD/remote.git"
git init --quiet --bare -b main "$remote"
git init --quiet -b main source
git -C source commit --quiet --allow-empty -m "test: initial source"
git -C source push --quiet "$remote" main
git clone --depth=1 --quiet "file://$remote" checkout
cd checkout
echo "unrelated change" > source-file
git add source-file
source_tree=$(git write-tree)

tip() { git --git-dir="$remote" rev-parse "$1"; }
reject() {
  if bash "$publish" "$1" > "$scratch/rejected.log" 2>&1; then
    echo "Unexpectedly accepted $1" >&2
    exit 1
  fi
}

reject main
reject cloudflare-pages
reject google-scholar-stats
mkdir -p _site/zh_cn _stats
for file in index.html zh_cn/index.html 404.html _headers old.txt; do
  echo "$file" > "_site/$file"
done
bash "$publish" cloudflare-pages
first=$(tip cloudflare-pages)
git --git-dir="$remote" cat-file -e "$first:.nojekyll"
bash "$publish" cloudflare-pages
[[ "$first" == "$(tip cloudflare-pages)" ]]
rm _site/old.txt
echo "new" > _site/index.html
bash "$publish" cloudflare-pages
[[ "$first" == "$(tip cloudflare-pages^)" ]]
[[ "$(git --git-dir="$remote" show cloudflare-pages:index.html)" == new ]]
if git --git-dir="$remote" cat-file -e "cloudflare-pages:old.txt" 2>/dev/null; then exit 1; fi

echo '{"citedby":0,"user_id":"owner","publications":{}}' > _stats/gs_data.json
echo "not for publishing" > _stats/noise
bash "$publish" google-scholar-stats
stats=$(tip google-scholar-stats)
[[ "$(git --git-dir="$remote" ls-tree --name-only "$stats")" == gs_data.json ]]
bash "$publish" google-scholar-stats
[[ "$stats" == "$(tip google-scholar-stats)" ]]
[[ "$source_tree" == "$(git write-tree)" ]]

# Advance the remote between negotiation and push, simulating another publisher.
previous=$(tip cloudflare-pages)
other=$(git --git-dir="$remote" commit-tree "$previous^{tree}" -p "$previous" -m "test: concurrent publish")
cat > .git/hooks/pre-push <<HOOK
#!/bin/sh
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE
git --git-dir="$remote" update-ref refs/heads/cloudflare-pages "$other" "$previous"
HOOK
chmod +x .git/hooks/pre-push
echo "concurrent change" > _site/index.html
reject cloudflare-pages
[[ "$other" == "$(tip cloudflare-pages)" ]]
rm .git/hooks/pre-push

git -C ../source commit --quiet --allow-empty -m "test: supersede the build"
git -C ../source push --quiet "$remote" main
bash "$publish" cloudflare-pages
[[ "$other" == "$(tip cloudflare-pages)" ]]
git remote set-url origin "$scratch/missing.git"
reject cloudflare-pages
echo "PASS: isolated publishing, no-op, deletion, history, race, stale build and offline checks"
