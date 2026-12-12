#!/usr/bin/env bash
# Publish one generated tree without changing the checkout, its index or its credentials.
set -euo pipefail

branch=${1:-}
case "$branch" in
  cloudflare-pages)
    directory="$PWD/_site"
    pathspec=.
    for file in index.html zh_cn/index.html 404.html _headers; do
      [[ -s "$directory/$file" ]] || { echo "Missing site file $file" >&2; exit 1; }
    done
    touch "$directory/.nojekyll"
    ;;
  google-scholar-stats)
    directory="$PWD/_stats"
    pathspec=gs_data.json
    [[ -s "$directory/$pathspec" ]] || { echo "Missing Scholar stats" >&2; exit 1; }
    ;;
  *) echo "Expected cloudflare-pages or google-scholar-stats" >&2; exit 2 ;;
esac

ref="refs/heads/$branch"
source_commit=$(git rev-parse HEAD)
git_dir=$(git rev-parse --absolute-git-dir)
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT

# A fresh, isolated index represents deletions as well as additions.
tree=$(
  export GIT_INDEX_FILE="$scratch/index"
  git -C "$directory" --git-dir="$git_dir" --work-tree="$directory" add --force --all -- "$pathspec"
  git write-tree
)

# An unavailable remote must never be interpreted as an empty destination.
remote=$(git ls-remote --heads origin "$ref" refs/heads/main)
main=$(awk '$2 == "refs/heads/main" {print $1}' <<< "$remote")
[[ -n "$main" ]] || { echo "Missing remote main branch" >&2; exit 1; }
if [[ "$branch" == cloudflare-pages && "$source_commit" != "$main" ]]; then
  echo "Source is no longer the tip of main. Skipping this superseded build."
  exit 0
fi

previous=$(awk -v ref="$ref" '$2 == ref {print $1}' <<< "$remote")
set --
if [[ -n "$previous" ]]; then
  git fetch --no-tags --depth=1 origin "$previous"
  if [[ "$tree" == "$(git rev-parse 'FETCH_HEAD^{tree}')" ]]; then
    echo "$branch is already up to date."
    exit 0
  fi
  set -- -p "$previous"
fi

commit=$(git -c user.name='github-actions[bot]' \
  -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit-tree "$tree" "$@" -m "chore(deploy): publish $branch from $source_commit")
# A concurrent update must be rejected rather than overwritten.
git push origin "$commit:$ref"
