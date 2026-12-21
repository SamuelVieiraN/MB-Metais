
## 02/12/2026 — Interruptores no catálogo da loja
- Colunas "Loja" (Na loja/Fora) e "Preço" (Mostra/Sob consulta) trocadas por interruptores estilo iPhone: verde = Ativo, cinza = Desligado. Colunas agora: "Na loja online" e "Mostrar preço". Texto de ajuda atualizado.

## 02/12/2026 (noite) — Movimentações com abas
- O botão lateral flutuante (Produtos/Peças) foi removido. Agora há duas abas logo abaixo da explicação: **Produtos** e **Peças**; cada uma mostra só a sua parte (abre em Produtos).

## 21/12/2026 — Identidade visual da empresa, modelo de planilha e revisão geral
- Recebido do designer: logo (PDF) e papelaria (cartão e etiqueta) + paleta Pantone 3262 CP, 289 CP, 7718 CP e 311 CP. Detalhes em `docs/identidade-visual.md`.
- Paleta nova aplicada a todo o sistema e à loja (tema claro e escuro); fonte Open Sans hospedada no site; **tema claro agora é o padrão** (escuro só por escolha da pessoa).
- Logos redesenhados em vetor (colorido, escuro, preto, branco e só a gota) e aplicados: menu, login, loja, rodapé, janelas de conta, páginas legais, favicon, ícone do celular (manifesto), tela de carregamento e imagem de compartilhamento do link da loja.
- Dados da empresa do cartão: telefone (85) 99605-9874 e e-mail vendas@mbmetais.com.br preenchidos em `js/company.js` (WhatsApp ainda vazio, depende de confirmação).
- Modelo de planilha de estoque: `modelos/modelo-estoque-mb-metais.xlsx` (Leia-me, Peças, Produtos, Ficha técnica, Exemplo; listas, validações e coluna "Conferência"). O botão "Baixe a planilha modelo" do sistema entrega esse arquivo. Gerador: `tools/gerar_modelo_excel.py`.
- Revisão: corrigida rolagem lateral da tela Reposição no celular; botão Entrar da loja na cor da marca. Testes de tela agora ficam no repositório (`tests/e2e/`).
