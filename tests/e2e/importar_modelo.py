"""Envia a planilha modelo (preenchida e vazia) ao importador do sistema (modo demonstração) e confere a prévia.
Uso: python3 tests/e2e/importar_modelo.py <valido.xlsx> <vazio.xlsx>"""
import sys
from playwright.sync_api import sync_playwright
B = 'http://127.0.0.1:8099'; ok = True
def check(n, c):
    global ok; ok &= bool(c); print(('OK    ' if c else 'FALHA ') + n)
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport=dict(width=1360, height=900))
    ctx.route('**/js/config.js', lambda r: r.fulfill(body='window.APP_CONFIG={};', content_type='text/javascript'))
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/index.html'); pg.wait_for_selector('#login-form')
    pg.fill('input[type=email]', 'gerente@mbmetais.demo'); pg.fill('input[type=password]', 'gerente123'); pg.click('#login-form button[type=submit]')
    pg.wait_for_selector('#tabs .tab'); pg.wait_for_timeout(600)
    pg.evaluate("App.tab='planilhas'; App.render(true)"); pg.wait_for_selector('#sheet-file', state='attached')
    pg.set_input_files('#sheet-file', sys.argv[1]); pg.wait_for_selector('.preview, .banner', timeout=8000); pg.wait_for_timeout(500)
    t = pg.locator('#view').inner_text()
    check('planilha preenchida: 3 peças novas', 'Peça Nova A' in t and 'Peça Nova B' in t and 'Peça Nova C' in t)
    check('planilha preenchida: produto novo e ficha técnica', 'Produto Novo Z' in t)
    check('planilha preenchida: sem avisos de linha ignorada', 'ignorada' not in t and 'não encontrada' not in t)
    pg.screenshot(path='/home/claude/work/xl/previa.png')
    pg.evaluate("App.tab='planilhas'; App.render(true)"); pg.wait_for_selector('#sheet-file', state='attached')
    pg.set_input_files('#sheet-file', sys.argv[2]); pg.wait_for_timeout(1500)
    t2 = pg.locator('#view').inner_text()
    check('planilha vazia: não quebra e não inventa mudanças', 'Peça Nova' not in t2 and not errs)
    print(t2[:300].replace('\n', ' | '))
    check('sem erros de JavaScript', not errs)
    br.close()
sys.exit(0 if ok else 1)
