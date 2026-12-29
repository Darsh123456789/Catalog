#!/bin/bash
# Puts what a build made on the "test-build" release, where anyone can open it.
name=$1; shift
mkdir -p out/$name; cp *.png *.log out/$name/ 2>/dev/null
find shots "$HOME/.maestro" -name "*.png" -exec cp {} out/$name/ \; 2>/dev/null
grep -E "error:|BUILD|FAILURE|What went wrong" -A6 build.log 2>/dev/null | head -200 > out/$name/errors.txt
tar czf $name-check.tgz -C out $name
gh release view test-build >/dev/null 2>&1 || gh release create test-build --prerelease --title "Catalogs test build" --notes "For trying the Android app. Open Catalogs.apk on an Android phone."
for f in $name-check.tgz "$@"; do [ -f "$f" ] && gh release upload test-build "$f" --clobber; done
true
