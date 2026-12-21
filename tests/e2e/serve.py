#!/usr/bin/env python3
"""Servidor local de teste: serve o site com os mesmos cabeçalhos (CSP) do vercel.json e URLs sem .html.
Uso (na pasta do projeto): python3 tests/e2e/serve.py [porta]"""
import http.server, json, os, sys
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8099
cfg = json.load(open('vercel.json'))
HEAD = {h['key']: h['value'] for r in cfg['headers'] if r['source'] == '/(.*)' for h in r['headers']}
HEAD.pop('Strict-Transport-Security', None)
class H(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path):
        p = super().translate_path(path)
        if not os.path.exists(p) and os.path.exists(p + '.html'):
            return p + '.html'
        return p
    def end_headers(self):
        for k, v in HEAD.items(): self.send_header(k, v)
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer(('127.0.0.1', PORT), H).serve_forever()
