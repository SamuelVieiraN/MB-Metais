# Revisão geral — 02/12/2026

Escopo: código, segurança, integração, celular/navegadores, visual e usabilidade.
Verificado: testes de banco (126+25), navegador (46/14/62/31), XSS (nenhum vetor), simulação de 6 aparelhos (Android/iOS/tablet) em Chromium. Não testado: Safari e Firefox reais; site publicado.
Os itens 1–18 vêm de revisão de código por agente (feature-dev:code-reviewer), ainda não reproduzidos um a um.

## Já corrigido (CSS, publicado)
- Campos com 16px (iPhone não dá zoom), alvos de toque >= 40px (olho de senha, tema, rodapé).

## Prioridade alta (precisa da sua aprovação: mexe em produção/banco)
1. Rate limit `_throttle` não conta tentativas que falham (transação desfeita) — o limite de cadastro quase não protege.
2. Fixação de sessão pelo link `#access_token` em `consumeHash` — exigir PKCE/validação.
3. Funcionário altera fotos públicas e aceita URL de qualquer host — restringir ao gerente e ao bucket do projeto.
4. 2FA opcional também para o gerente — exigir `aal2` para gerente.
5. CPF/telefone/endereço no `user_metadata` (vai dentro do JWT) — mover para sessionStorage + `register_customer` após login, e limpar o campo.
6. CAPTCHA (Turnstile) não configurado; signups diretos viram origem 'painel' na lista de Usuários.

## Média/baixa (código do app, posso aplicar já)
7. Sessão da equipe apagada offline/5xx/429 no refresh (supabase.js) — tratar rede, limpar só em 400/401, refresh único.
8. Logout global derruba todos os aparelhos — usar `scope=local`.
9. CSP `*.supabase.co` -> só o seu projeto (connect-src/img-src).
10. Paginação sem `order` estável em getAll (bom, part_costs, product_prices).
11. Conta fica em "Carregando…" se loadMe falhar — mostrar erro + tentar de novo.
12. Cliente bloqueado vê mensagem de "conta da equipe".
13. `<dialog>` sem fallback (iOS <15.4, Firefox <98).
14. Endereço em `requests.note` sobrevive à exclusão da conta (LGPD) — anonimizar.
15. RLS com `is_active()` por linha — usar `(select ...)`.
16. Duplicação loja.js x supabase.js (friendly/refresh/fetch) — extrair módulo.
17. Upload órfão em setPhoto.
18. CPF duplicado revela existência do documento.

## Pendências suas
- Supabase Auth: Site URL `https://mb-metais.vercel.app/loja`, Redirect `https://mb-metais.vercel.app/**`.
- company.js (contato/DPO); textos legais precisam de advogado; proteção de senha vazada (plano Pro).
- Ainda abaixo de 40px: link da barra superior (75x19).
