#!/usr/bin/env python3
"""Собирает js/pages.js — копии всех страниц для pjax при открытии сайта как file://.
Запускать после правок HTML:  python tools/build-pages.py
(через http-сервер файл не нужен — pjax берёт свежие страницы по сети)."""
import glob, json, os
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
pages = {os.path.basename(p): open(p, encoding='utf-8').read() for p in sorted(glob.glob(os.path.join(root, '*.html')))}
with open(os.path.join(root, 'js', 'pages.js'), 'w', encoding='utf-8') as f:
    f.write('/* авто-сборка: python tools/build-pages.py */\nwindow.Ritm = window.Ritm || {};\nwindow.Ritm.pages = ')
    json.dump(pages, f, ensure_ascii=False)
    f.write(';\n')
print(len(pages), 'страниц')
