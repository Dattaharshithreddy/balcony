#!/usr/bin/env python3
"""Packs the app screens into one page for the iOS app (needs npx for esbuild)."""
import base64, os, re, shutil, subprocess
os.chdir(os.path.join(os.path.dirname(__file__), '..')); U = 'app/src/main/assets/ui/'
js = subprocess.check_output(['npx', '-y', 'esbuild@0.24.0', U + 'app.js', '--bundle', '--format=iife', '--charset=utf8', '--target=safari16'], text=True)
b64 = lambda p: base64.b64encode(open(U + p, 'rb').read()).decode()
css = re.sub(r'url\((fonts/[\w-]+\.woff2)\)', lambda m: f'url(data:font/woff2;base64,{b64(m[1])})', open(U + 'style.css').read())
safe = lambda s: re.sub(r'</script', r'<\\/script', s, flags=re.I)
h = open(U + 'index.html').read()
h = h.replace('<link rel="stylesheet" href="style.css">', '<style>' + css + '</style>').replace('src="scene.svg"', 'src="data:image/svg+xml;base64,' + b64('scene.svg') + '"')
h = h.replace('<script src="lib/mqtt.min.js"></script>', '<script>' + safe(open(U + 'lib/mqtt.min.js').read()) + '</script>').replace('<script type="module" src="app.js"></script>', '<script>' + safe(js) + '</script>')
assert 'src="app.js"' not in h and 'href="style.css"' not in h
open('ios/Balcony/ui.html', 'w').write(h); shutil.copy('app/src/main/assets/player.js', 'ios/Balcony/player.js'); print('ui.html', len(h))
