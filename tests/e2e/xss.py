"""Teste de segurança de tela: nomes com HTML malicioso não podem virar HTML/JavaScript em nenhuma aba (modo demonstração)."""
import sys
from playwright.sync_api import sync_playwright
B = 'http://127.0.0.1:8099'; PAY = '<img src=x onerror="window.__xss=1">"\'<b id=xssb>'
bad = []
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport=dict(width=1360, height=900))
    ctx.route('**/js/config.js', lambda r: r.fulfill(body='window.APP_CONFIG={};', content_type='text/javascript'))
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(B + '/index.html'); pg.wait_for_selector('#login-form')
    pg.fill('input[type=email]', 'gerente@mbmetais.demo'); pg.fill('input[type=password]', 'gerente123'); pg.click('#login-form button[type=submit]')
    pg.wait_for_selector('#tabs .tab'); pg.wait_for_timeout(600)
    pg.evaluate("""(pay) => { const s = App.state;
      s.parts.forEach(p => { p.name = pay; p.code = pay; });
      s.products.forEach(p => { p.name = pay; p.category = pay; p.code = pay; });
      (s.orders||[]).forEach(o => { o.customer = pay; o.code = pay; o.note = pay; });
    }""", PAY)
    tabs = pg.evaluate("Object.keys(App.tabsById || {}).length ? Object.keys(App.tabsById) : (App.tabList ? App.tabList.map(t=>t.id) : [])")
    ids = tabs or ['hoje','calendario','mostruario','pecas','recebimento','reposicao','conferencia','produtos','montados','simulacao','pedidos','movimentacoes','financeiro','planilhas','usuarios','catalogo']
    for t in ids:
        try:
            pg.evaluate(f"App.tab='{t}'; App.render(true)"); pg.wait_for_timeout(250)
        except Exception as e:
            continue
        if pg.evaluate("window.__xss === 1 || !!document.querySelector('img[src=x], #xssb')"): bad.append(t)
    pg.evaluate("App.tab='pecas'; App.render(true)"); pg.wait_for_timeout(250)
    if '<img src=x' not in pg.locator('#view').inner_text(): bad.append('(o texto malicioso não apareceu como texto: teste inválido)')
    print('abas testadas:', len(ids), '· com problema:', bad or 'nenhuma', '· erros JS:', errs or 'nenhum')
    br.close()
sys.exit(1 if bad else 0)
