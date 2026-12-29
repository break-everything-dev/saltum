#!/bin/sh
# Publish a GitHub release so that it never exists without its files: create a
# draft, attach them, check that GitHub has exactly those files, publish.
#
#   scripts/publish-release.sh v1.2.3 notes.md dist/one.user.js [...]
#
# Run by .github/workflows/release.yml, which provides GH_TOKEN,
# GITHUB_REPOSITORY and GITHUB_SHA. Uses the GitHub CLI (gh).
set -eu

tag=$1
notes=$2
shift 2
[ $# -gt 0 ] || { echo "no files to attach" >&2; exit 1; }
repo=$GITHUB_REPOSITORY

# Every release, drafts included: id, tag, is it a draft.
releases=$(gh api --paginate "repos/$repo/releases" --jq '.[] | [.id, .tag_name, .draft] | @tsv')
same=$(printf '%s\n' "$releases" | awk -v t="$tag" '$2 == t')
if printf '%s\n' "$same" | grep -q 'false$'; then
  echo "$tag is already published. Bump the version in package.json first." >&2
  exit 1
fi
# A draft left by a run that failed half-way: start over.
for id in $(printf '%s\n' "$same" | awk '$3 == "true" { print $1 }'); do
  gh api -X DELETE "repos/$repo/releases/$id"
done

id=$(gh api "repos/$repo/releases" \
  -f tag_name="$tag" -f target_commitish="$GITHUB_SHA" -f name="Saltum $tag" \
  -F body=@"$notes" -F draft=true --jq .id)

for file in "$@"; do
  name=$(basename "$file")
  gh api -X POST "https://uploads.github.com/repos/$repo/releases/$id/assets?name=$name" \
    -H 'Content-Type: text/javascript; charset=utf-8' --input "$file" --jq '"attached " + .name'

  # What GitHub will serve must be what was built.
  asset=$(gh api "repos/$repo/releases/$id/assets" --jq ".[] | select(.name == \"$name\") | .id")
  gh api -H 'Accept: application/octet-stream' "repos/$repo/releases/assets/$asset" > "$file.served"
  cmp "$file" "$file.served"
done

gh api -X PATCH "repos/$repo/releases/$id" -F draft=false -f make_latest=true --jq '"published " + .html_url'
