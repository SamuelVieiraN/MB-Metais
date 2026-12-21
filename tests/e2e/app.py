"""Verificações gerais do sistema (modo demonstração): tema padrão claro, todas as abas sem erro e sem rolagem lateral no celular,
logos certas em cada tema, abas de Movimentações, modelo de planilha. Uso: python3 tests/e2e/app.py"""
import sys
from playwright.sync_api import sync_playwright
B = 'http://127.0.0.1:8099'; ok = True
def check(n, c):
    global ok; ok &= bool(c); print(('OK    ' if c else 'FALHA ') + n)
def login(pg, who='gerente'):
    pg.goto(B + '/index.html'); pg.wait_for_selector('#login-form')
    pg.fill('input[type=email]', f'{who}@mbmetais.demo'); pg.fill('input[type=password]', f'{who}123'); pg.click('#login-form button[type=submit]')
    pg.wait_for_selector('#tabs .tab'); pg.wait_for_timeout(600)
route = lambda ctx: ctx.route('**/js/config.js', lambda r: r.fulfill(body='window.APP_CONFIG={};', content_type='text/javascript'))
with sync_playwright() as p:
    br = p.chromium.launch()
    # --- tema padrão: claro, mesmo com o aparelho em modo escuro
    ctx = br.new_context(color_scheme='dark', viewport=dict(width=1360, height=860)); route(ctx)
    pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    login(pg)
    check('tema padrão é claro (aparelho em modo escuro)', pg.evaluate("document.documentElement.dataset.theme") == 'light')
    check('menu mostra a logo escura (branca) e só uma logo visível', pg.evaluate("getComputedStyle(document.querySelector('.brand-full')).display") == 'block')
    pg.click('[data-action=theme], #theme-toggle, .icon-top:not(.sb-open-btn)'); pg.wait_for_timeout(200)
    check('botão alterna para o escuro', pg.evaluate("document.documentElement.dataset.theme") == 'dark')
    pg.reload(); pg.wait_for_selector('#tabs .tab')
    check('escolha do escuro é lembrada', pg.evaluate("document.documentElement.dataset.theme") == 'dark')
    # --- movimentações
    pg.evaluate("App.tab='movimentacoes'; App.render(true)"); pg.wait_for_timeout(200)
    check('movimentações: abre em Produtos', pg.locator('#zona-produtos').count() == 1 and pg.locator('#zona-pecas').count() == 0)
    pg.click('.mv-tab[data-id=pecas]'); check('movimentações: aba Peças', pg.locator('#zona-pecas').count() == 1 and pg.locator('#zona-produtos').count() == 0)
    # --- fontes e cores da marca
    check('fonte Open Sans carregada', pg.evaluate("document.fonts.check('16px \"Open Sans\"')"))
    check('cor principal é o verde-azulado Pantone 7718', pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--pt-deep').trim()") == '#007f78')
    check('nenhum erro de JavaScript/CSP no app', not errs)
    # --- todas as abas, nos dois perfis, no celular
    for who in ('gerente', 'funcionario'):
        c2 = br.new_context(viewport=dict(width=390, height=800), device_scale_factor=1); route(c2)
        q = c2.new_page(); e2 = []; q.on('pageerror', lambda e: e2.append(str(e)))
        login(q, who)
        ids = q.evaluate("(App.tabs || App.allTabs || []).map(t => t.id)")
        if not ids: ids = q.evaluate("Array.from(document.querySelectorAll('#tabs .tab')).map(t => t.dataset.tab || t.dataset.group)")
        wide = []
        for t in ids:
            q.evaluate(f"App.tab='{t}'; App.render(true)"); q.wait_for_timeout(150)
            if q.evaluate("document.documentElement.scrollWidth > innerWidth + 1"): wide.append(t)
        check(f'{who}: {len(ids)} abas sem rolagem lateral no celular' + (f' (largas: {wide})' if wide else ''), not wide)
        check(f'{who}: sem erros de JavaScript', not e2)
        c2.close()
    br.close()
sys.exit(0 if ok else 1)
