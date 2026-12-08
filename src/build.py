"""Builds the website (index.html at the repository root) and a single-file offline copy.

Edit src/reader.html, then run:  python3 src/build.py
"""
import os, shutil
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.dirname(here)
rd = lambda *p: open(os.path.join(here, *p), encoding='utf-8').read()
src = rd('reader.html').replace('/*FONTS*/', rd('fonts-inline.css')).replace('/*JSZIP*/', rd('vendor', 'jszip.min.js'))
head = '''<meta name="wbw-pwa" content="1">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="icon" href="icon-192.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Word by Word">
<meta name="apple-mobile-web-app-status-bar-style" content="black">'''
site = src.replace('<!--PWAHEAD-->', head).replace('</body>', '<script type="module" src="sync.js"></script>\n</body>')
open(os.path.join(root, 'index.html'), 'w', encoding='utf-8').write(site)
# One self-contained file with no sync, for opening straight from a phone's storage.
open(os.path.join(root, 'word-by-word-offline.html'), 'w', encoding='utf-8').write(src.replace('<!--PWAHEAD-->\n', ''))
for f in ['sw.js', 'manifest.webmanifest']: shutil.copy(os.path.join(here, f), root)
for f in os.listdir(os.path.join(here, 'icons')): shutil.copy(os.path.join(here, 'icons', f), root)
os.makedirs(os.path.join(root, 'vendor'), exist_ok=True)
shutil.copy(os.path.join(here, 'vendor', 'firebase.js'), os.path.join(root, 'vendor', 'firebase.js'))
print('built index.html and word-by-word-offline.html')
