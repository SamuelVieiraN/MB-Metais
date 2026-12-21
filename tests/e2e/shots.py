"""Tira fotos das telas principais nos dois temas (modo demonstração) e confere erros de JavaScript/CSP.
Uso: python3 tests/e2e/shots.py <pasta-de-saida>"""
import sys, os
from playwright.sync_api import sync_playwright
OUT = sys.argv[1]; os.makedirs(OUT, exist_ok=True)
B = 'http://127.0.0.1:8099'
errs = []
def attach(pg, tag):
    pg.on('pageerror', lambda e: errs.append(f'{tag}: {e}'))
    pg.on('console', lambda m: errs.append(f'{tag}: {m.text}') if m.type == 'error' else None)
with sync_playwright() as p:
    br = p.chromium.launch()
    for theme in ('claro', 'escuro'):
        for dev, vp in (('pc', dict(width=1360, height=860)), ('cel', dict(width=390, height=800))):
            ctx = br.new_context(viewport=vp, device_scale_factor=1)
            ctx.route('**/js/config.js', lambda r: r.fulfill(body='window.APP_CONFIG={};', content_type='text/javascript'))
            ctx.add_init_script(f"try{{localStorage.setItem('mb:tema','{theme}')}}catch(e){{}}")
            pg = ctx.new_page(); attach(pg, f'{theme}/{dev}')
            pg.goto(B + '/index.html'); pg.wait_for_selector('#login-form'); pg.wait_for_timeout(900)
            pg.screenshot(path=f'{OUT}/{theme}-{dev}-login.png')
            pg.fill('input[type=email]', 'gerente@mbmetais.demo'); pg.fill('input[type=password]', 'gerente123'); pg.click('#login-form button[type=submit]')
            pg.wait_for_selector('#tabs .tab')
            pg.wait_for_timeout(800)
            for tab in ('hoje', 'pedidos', 'movimentacoes'):
                pg.evaluate(f"App.tab='{tab}'; App.render(true)"); pg.wait_for_timeout(300)
                pg.screenshot(path=f'{OUT}/{theme}-{dev}-{tab}.png')
            if dev == 'pc':
                pg.evaluate("App.tab='catalogo'; App.render(true)"); pg.wait_for_timeout(300)
                pg.screenshot(path=f'{OUT}/{theme}-{dev}-mostruario.png')
            lg = br.new_context(viewport=vp, device_scale_factor=1)
            lg.add_init_script(f"try{{localStorage.setItem('mb:tema','{theme}')}}catch(e){{}}")
            lg.route('**/js/config.js', lambda r: r.fulfill(body='window.APP_CONFIG={};', content_type='text/javascript'))
            q = lg.new_page(); attach(q, f'loja {theme}/{dev}')
            q.goto(B + '/loja'); q.wait_for_selector('.lj-brand'); q.wait_for_timeout(900)
            q.screenshot(path=f'{OUT}/{theme}-{dev}-loja.png')
            q.goto(B + '/privacidade'); q.wait_for_timeout(500); q.screenshot(path=f'{OUT}/{theme}-{dev}-legal.png')
            ctx.close(); lg.close()
    br.close()
print('erros:', errs if errs else 'nenhum')
