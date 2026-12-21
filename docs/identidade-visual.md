# Identidade visual da M&B Metais

Material recebido do designer da empresa (logo e papelaria) e como foi aplicado no sistema.

## Cores (Pantone, como no guia do designer)

| Uso | Pantone | Cor (tela) | No código |
|---|---|---|---|
| Verde-água (cor da marca, gradiente da gota) | 3262 CP | `#19B1A2` | `--pt-teal` / `--brand-2` |
| Azul-marinho (fundos escuros, textos, menu) | 289 CP | `#122E53` | `--pt-navy` / `--ink` |
| Verde-azulado profundo (botões e links) | 7718 CP | `#007F78` | `--pt-deep` / `--brand` |
| Azul-céu (destaques no fundo escuro) | 311 CP | `#5BBFCF` | `--pt-sky` / `--side-accent` |
| Preto da marca (texto do logo) | CMYK 20/20/20/100 | `#110D0E` | só no logo |

Regras de contraste: texto branco só sobre `#007F78` ou mais escuro (o `#19B1A2` puro é claro demais para texto branco; ele fica para ícones, gradientes e destaques). No tema escuro o botão usa `#0D8C81` e o texto de destaque usa `#6FD6CB`.

## Fontes

- **Open Sans**: fonte de todo o sistema (hospedada em `fonts/`, licença livre SIL OFL).
- **Arrus BT** (só no logotipo): é fonte comercial; as letras já estão desenhadas dentro dos arquivos do logo, então o site não precisa dela.

## Logos (pasta `img/`, todos em SVG)

- `logo-mb.svg`: colorido, para fundo claro.
- `logo-mb-escuro.svg`: letras brancas, para fundo azul-marinho/escuro (menu, login, rodapé, tema escuro).
- `logo-mb-preto.svg` e `logo-mb-branco.svg`: versões de uma cor só (carimbo, impressão, marca d'água).
- `marca.svg` e `marca-branca.svg`: só a gota.
- `favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`: ícones do navegador e do celular.
- `og-loja.jpg`: imagem que aparece quando o link da loja é compartilhado (WhatsApp, redes).
- Os logos foram redesenhados em vetor a partir do PDF do designer (`logo.pdf`); o degradê da gota foi reproduzido em SVG. Se o designer enviar o arquivo vetorial original (.ai/.svg), vale trocar para ele.

## Onde aparece

Menu lateral (logo completo; só a gota quando o menu está recolhido), tela de login da equipe, cabeçalho e rodapé da loja, janelas de entrar/criar conta, páginas legais, favicon, ícone do celular, tela de carregamento (gota pulsando), imagem de compartilhamento do link da loja.

## Tema

O tema **claro é o padrão**, mesmo que o aparelho esteja em modo escuro. O escuro só entra se a pessoa clicar no botão (lua/sol), e a escolha fica lembrada.

## Ideias para continuar (ver a conversa de 21/12/2026)

1. Papel timbrado digital: proposta/orçamento e pedido em PDF com a gota, as curvas da papelaria e os dados do cartão.
2. Curvas da papelaria (verde-água e azul) como fundo do login, do banner da loja e do rodapé.
3. E-mails automáticos do Supabase (confirmação de conta, recuperar senha) com a logo e as cores da marca.
4. Planilhas exportadas com cabeçalho nas cores da marca e a logo.
5. Etiquetas e QR Code com a logo para peças e produtos montados.
6. Botão "instalar no celular" (o ícone e o manifesto já estão prontos).
7. Fotos dos produtos com fundo padronizado e selo discreto da marca.
8. Cartão digital da empresa (QR para a loja e WhatsApp), igual ao cartão impresso do Marcos.

## Acabamento estilo iOS (21/12/2026)
Bloco final de `css/style.css` ("Acabamento estilo iOS"). Variáveis: `--spring` (mola leve), `--ios-out` (desacelera). Pílula deslizante: `UI.slideThumbs()` em `js/ui.js`. Barra de abas do celular: `renderTabbar()` em `js/app.js`. Ícones: SF Symbols não pode ser usado em site; seguimos com SVG próprio.
