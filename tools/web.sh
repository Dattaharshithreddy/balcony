#!/bin/sh
# Builds the iPhone web version into docs/ (served by GitHub Pages).
set -e
cd "$(dirname "$0")/.."
rm -rf docs; mkdir docs; cp -r app/src/main/assets/ui/. docs/; cp web/web.js docs/; cp web/icon.png docs/ 2>/dev/null || true
date -u +%Y%m%d%H%M > docs/version.txt; touch docs/.nojekyll
python3 - <<'P'
s=open('docs/index.html').read()
s=s.replace('<title>Balcony</title>','<title>Balcony: watch movies together</title><meta name="description" content="Join your friend\'s movie from any phone."><meta name="referrer" content="strict-origin-when-cross-origin"><meta name="theme-color" content="#0a0d18"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Balcony"><meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"><link rel="apple-touch-icon" href="icon.png"><link rel="icon" href="icon.png">')
s=s.replace('<script src="lib/mqtt.min.js"></script>','<script src="web.js"></script><script src="lib/mqtt.min.js"></script>')
s=s.replace('placeholder="Search YouTube or paste a link"','placeholder="Paste a YouTube link"')
open('docs/index.html','w').write(s)
P
