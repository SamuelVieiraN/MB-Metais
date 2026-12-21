#!/usr/bin/env python3
"""Gera modelos/modelo-estoque-mb-metais.xlsx (planilha modelo para atualizar o estoque no sistema).
As abas e os títulos das colunas precisam ficar iguais aos que o importador reconhece (js/sheets.js)."""
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import FormulaRule
from openpyxl.comments import Comment
from openpyxl.utils import get_column_letter as L

NAVY, TEAL, DEEP, SKY = '122E53', '19B1A2', '007F78', '5BBFCF'
F = 'Open Sans'
thin = Side(style='thin', color='C9D6DF')
BOX = Border(left=thin, right=thin, top=thin, bottom=thin)
NMAX = 1000  # linhas preparadas (validações e conferência)

wb = Workbook()

def head(ws, row, titles, widths, required):
    for i, (t, w) in enumerate(zip(titles, widths), 1):
        c = ws.cell(row=row, column=i, value=t)
        c.font = Font(name=F, bold=True, color='FFFFFF', size=11)
        c.fill = PatternFill('solid', fgColor=NAVY if required[i - 1] else DEEP)
        c.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
        c.border = BOX
        ws.column_dimensions[L(i)].width = w
    ws.row_dimensions[row].height = 34

def body_style(ws, ncols, first=2, last=NMAX + 1, text_cols=(), fmt=None):
    for r in range(first, last + 1):
        for c in range(1, ncols + 1):
            cell = ws.cell(row=r, column=c)
            cell.font = Font(name=F, size=11)
            cell.border = BOX
            if c in text_cols: cell.number_format = '@'
            if fmt and c in fmt: cell.number_format = fmt[c]

def note(ws, ref, txt):
    cm = Comment(txt, 'M&B Metais'); cm.width = 320; cm.height = 130; ws[ref].comment = cm

def dv_num(ws, rng, kind, title, msg, minimum=0, decimal=False):
    dv = DataValidation(type='decimal' if decimal else 'whole', operator='greaterThanOrEqual', formula1=str(minimum), allow_blank=True,
                        errorStyle='stop', errorTitle=title, error=msg, showErrorMessage=True, promptTitle=title, prompt=kind, showInputMessage=True)
    ws.add_data_validation(dv); dv.add(rng)

def check_col(ws, col, formula_for_row, width=44):
    """Coluna 'Conferência' (só para você; o sistema ignora): avisa o que está errado na linha."""
    c = ws.cell(row=1, column=col, value='Conferência (não é lida pelo sistema)')
    c.font = Font(name=F, bold=True, color=NAVY, size=10); c.fill = PatternFill('solid', fgColor='E6EEF2')
    c.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True); c.border = BOX
    ws.column_dimensions[L(col)].width = width
    for r in range(2, NMAX + 2):
        cell = ws.cell(row=r, column=col, value=formula_for_row(r))
        cell.font = Font(name=F, size=10, color='B02A22', bold=True); cell.border = BOX
        cell.fill = PatternFill('solid', fgColor='F7FAFB')

# ---------------------------------------------------------------- LEIA-ME
ws = wb.active; ws.title = 'Leia-me'
ws.sheet_view.showGridLines = False
ws.column_dimensions['A'].width = 3; ws.column_dimensions['B'].width = 30; ws.column_dimensions['C'].width = 20; ws.column_dimensions['D'].width = 78
ws.merge_cells('B2:D2'); ws['B2'] = 'M&B Metais · Planilha modelo para atualizar o estoque'
ws['B2'].font = Font(name=F, bold=True, size=18, color='FFFFFF'); ws['B2'].fill = PatternFill('solid', fgColor=NAVY)
ws['B2'].alignment = Alignment(vertical='center', indent=1); ws.row_dimensions[2].height = 44
ws.merge_cells('B3:D3'); ws['B3'] = 'Preencha as abas Peças, Produtos e Ficha técnica. Depois, no sistema: Gerência › Planilhas › Atualizar a partir de uma planilha.'
ws['B3'].font = Font(name=F, size=11, color=NAVY); ws['B3'].fill = PatternFill('solid', fgColor='E0F4F2'); ws['B3'].alignment = Alignment(wrap_text=True, vertical='center', indent=1); ws.row_dimensions[3].height = 36

r = 5
def title(txt):
    global r
    ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=4)
    c = ws.cell(row=r, column=2, value=txt); c.font = Font(name=F, bold=True, size=13, color=DEEP)
    c.border = Border(bottom=Side(style='medium', color=TEAL)); ws.row_dimensions[r].height = 26; r += 1
def line(a, b, c_, bold=False, fill=None):
    global r
    for i, v in enumerate((a, b, c_), 2):
        cell = ws.cell(row=r, column=i, value=v); cell.font = Font(name=F, size=10.5, bold=bold or i == 2, color='FFFFFF' if fill == NAVY else '1F2D3D')
        cell.alignment = Alignment(wrap_text=True, vertical='top'); cell.border = BOX
        if fill: cell.fill = PatternFill('solid', fgColor=fill)
    ws.row_dimensions[r].height = max(22, 15 * (1 + len(str(c_)) // 78)); r += 1

title('1. Regras de ouro')
for t in [
    'Não mude o nome das abas (Peças, Produtos, Ficha técnica) nem os títulos da primeira linha de cada uma.',
    'Escreva os dados a partir da linha 2. Uma linha = uma peça (ou um produto, ou um item da ficha técnica).',
    'Não precisa preencher as três abas: preencha só as que quiser atualizar. O que ficar em branco NÃO é alterado no sistema.',
    'Use SEMPRE o mesmo código e o mesmo nome. O sistema reconhece pelo Código; se não houver código, pelo nome (sem diferenciar maiúsculas e acentos).',
    'Números sem texto junto: escreva 150 ou 12,50 (não "150 un" nem "R$ 12,50 cada"). Estoque e quantidades são números inteiros.',
    'A aba "Exemplo" mostra como preencher. Ela é só para olhar: o sistema não lê essa aba.',
    'Antes de aplicar, o sistema mostra o que vai mudar e baixa uma cópia da situação atual. Nada muda sem você confirmar.',
]:
    ws.merge_cells(start_row=r, start_column=2, end_row=r, end_column=4)
    c = ws.cell(row=r, column=2, value='•  ' + t); c.font = Font(name=F, size=10.5); c.alignment = Alignment(wrap_text=True, vertical='top'); ws.row_dimensions[r].height = 32; r += 1
r += 1
title('2. Aba "Peças" (estoque das peças)')
line('Coluna', 'Preenchimento', 'O que colocar', fill=NAVY)
line('Código', 'Opcional (recomendado)', 'Código interno da peça, como você usa. Texto ou número. Não repita o mesmo código em duas peças. Se a peça já existe no sistema, o código a identifica.')
line('Peça', 'OBRIGATÓRIO', 'Nome da peça. Linha sem nome é ignorada.')
line('Estoque', 'Opcional', 'Quantidade que você tem agora (número inteiro, 0 ou mais). Em branco = não altera o estoque. Como o sistema usa o número (substituir ou somar) é escolhido na tela de importação.')
line('Mínimo', 'Opcional', 'Quantidade mínima para o alerta de reposição (inteiro, 0 ou mais). Em branco = não altera.')
line('Custo unit. (R$)', 'Opcional', 'Quanto custa 1 unidade, em reais (12,50). Em branco = não altera. Só o gerente consegue importar custo.')
r += 1
title('3. Aba "Produtos"')
line('Coluna', 'Preenchimento', 'O que colocar', fill=NAVY)
line('Código', 'Opcional (recomendado)', 'Código (referência) do produto. Não repita.')
line('Produto', 'OBRIGATÓRIO', 'Nome do produto. Produto novo é criado; produto que já existe é atualizado.')
line('Categoria', 'Opcional', 'Escolha na lista ou digite outra. Produto novo sem categoria fica como "Sem categoria".')
line('Preço de venda (R$)', 'Opcional', 'Preço de venda de 1 unidade (150,00). Em branco = não altera (produto novo fica com 0).')
r += 1
title('4. Aba "Ficha técnica" (de que peças é feito cada produto)')
line('Coluna', 'Preenchimento', 'O que colocar', fill=NAVY)
line('Código do produto', 'Um dos dois (código ou nome)', 'Código do produto, igual ao da aba Produtos.')
line('Produto', 'Um dos dois (código ou nome)', 'Nome do produto, igual ao da aba Produtos.')
line('Código da peça', 'Um dos dois (código ou nome)', 'Código da peça, igual ao da aba Peças.')
line('Peça', 'Um dos dois (código ou nome)', 'Nome da peça, igual ao da aba Peças. Peça que não estiver cadastrada é ignorada: cadastre-a antes na aba Peças.')
line('Quantidade', 'OBRIGATÓRIO', 'Quantas unidades da peça entram em 1 produto (inteiro, 1 ou mais).')
line('Atenção', '', 'Uma linha para CADA peça de CADA produto. A ficha de um produto é SUBSTITUÍDA pelas linhas desta aba: se o produto aparecer aqui, liste todas as peças dele.', bold=True)
r += 1
title('5. Se o sistema avisar algo')
line('"linha sem nome da peça, ignorada"', '', 'A linha tem código mas falta o nome na coluna Peça.')
line('"estoque ... não é um número"', '', 'Há texto na coluna de número (ex.: "10 un"). Deixe só o número.')
line('"valor negativo"', '', 'Estoque, mínimo, custo e preço não podem ser negativos.')
line('"aparece mais de uma vez"', '', 'A mesma peça está em duas linhas; vale a última. Apague a repetida.')
line('"peça não encontrada"', '', 'Na Ficha técnica, o código ou nome da peça não bate com a aba Peças (ou a peça não está cadastrada).')
line('Coluna "Conferência"', '', 'Cada aba tem, à direita, uma coluna que mostra em vermelho o que está errado naquela linha. Ela não é lida pelo sistema. Corrija até ficar tudo em branco.')
ws.freeze_panes = 'A5'

# ---------------------------------------------------------------- PEÇAS
wp = wb.create_sheet('Peças')
head(wp, 1, ['Código', 'Peça', 'Estoque', 'Mínimo', 'Custo unit. (R$)'], [16, 46, 12, 12, 18], [False, True, False, False, False])
body_style(wp, 5, text_cols=(1,), fmt={5: '#,##0.00'})
note(wp, 'A1', 'Opcional, mas recomendado. Código interno da peça. Não repita.')
note(wp, 'B1', 'OBRIGATÓRIO. Nome da peça.')
note(wp, 'C1', 'Quantidade atual em estoque (número inteiro, 0 ou mais). Em branco = não altera.')
note(wp, 'D1', 'Quantidade mínima para o alerta de reposição (inteiro, 0 ou mais).')
note(wp, 'E1', 'Custo de 1 unidade em reais, ex.: 12,50.')
dv_num(wp, f'C2:D{NMAX+1}', 'Número inteiro, 0 ou mais', 'Número inteiro', 'Digite só um número inteiro, 0 ou mais (sem texto).')
dv_num(wp, f'E2:E{NMAX+1}', 'Valor em reais, 0 ou mais', 'Valor em reais', 'Digite só o valor em reais, 0 ou mais (ex.: 12,50).', decimal=True)
def peca_check(r):
    return (f'=IF(COUNTA(A{r}:E{r})=0,"",IF(TRIM(B{r})="","Falta o nome da peça",'
            f'IF(AND(A{r}<>"",COUNTIF($A$2:$A${NMAX+1},A{r})>1),"Código repetido",'
            f'IF(COUNTIF($B$2:$B${NMAX+1},B{r})>1,"Nome repetido (vale a última linha)",'
            f'IF(OR(AND(C{r}<>"",NOT(ISNUMBER(C{r}))),AND(D{r}<>"",NOT(ISNUMBER(D{r}))),AND(E{r}<>"",NOT(ISNUMBER(E{r})))),"Estoque, mínimo e custo precisam ser números",'
            f'IF(OR(AND(ISNUMBER(C{r}),C{r}<0),AND(ISNUMBER(D{r}),D{r}<0),AND(ISNUMBER(E{r}),E{r}<0)),"Não pode ser negativo",'
            f'IF(OR(AND(ISNUMBER(C{r}),C{r}<>INT(C{r})),AND(ISNUMBER(D{r}),D{r}<>INT(D{r}))),"Estoque e mínimo precisam ser inteiros","")))))))')
check_col(wp, 7, peca_check)
wp.freeze_panes = 'A2'; wp.auto_filter.ref = f'A1:E{NMAX+1}'

# ---------------------------------------------------------------- PRODUTOS
wd = wb.create_sheet('Produtos')
head(wd, 1, ['Código', 'Produto', 'Categoria', 'Preço de venda (R$)'], [16, 46, 28, 20], [False, True, False, False])
body_style(wd, 4, text_cols=(1,), fmt={4: '#,##0.00'})
note(wd, 'A1', 'Opcional, mas recomendado. Código (referência) do produto. Não repita.')
note(wd, 'B1', 'OBRIGATÓRIO. Nome do produto.')
note(wd, 'C1', 'Escolha na lista ou digite outra categoria.')
note(wd, 'D1', 'Preço de venda de 1 unidade em reais, ex.: 150,00.')
dv_num(wd, f'D2:D{NMAX+1}', 'Valor em reais, 0 ou mais', 'Preço de venda', 'Digite só o valor em reais, 0 ou mais (ex.: 150,00).', decimal=True)
cats = wb.create_sheet('Listas')
cats['A1'] = 'Categorias'; cats['A1'].font = Font(name=F, bold=True)
for i, c in enumerate(['Torneiras básicas', 'Torneiras alto padrão', 'Duchas higiênicas', 'Chuveiros básicos', 'Chuveiros médio padrão', 'Chuveiros alto padrão', 'Acessórios', 'Sem categoria'], 2):
    cats.cell(row=i, column=1, value=c)
cats['C1'] = 'Esta aba só guarda as listas usadas nas escolhas. Você pode acrescentar categorias na coluna A (até a linha 40).'
cats.column_dimensions['A'].width = 30; cats.column_dimensions['C'].width = 80
dvc = DataValidation(type='list', formula1='=Listas!$A$2:$A$40', allow_blank=True, errorStyle='warning', errorTitle='Categoria nova',
                     error='Essa categoria não está na lista. Se for uma categoria nova mesmo, clique em Sim.', showErrorMessage=True)
wd.add_data_validation(dvc); dvc.add(f'C2:C{NMAX+1}')
def prod_check(r):
    return (f'=IF(COUNTA(A{r}:D{r})=0,"",IF(TRIM(B{r})="","Falta o nome do produto",'
            f'IF(AND(A{r}<>"",COUNTIF($A$2:$A${NMAX+1},A{r})>1),"Código repetido",'
            f'IF(COUNTIF($B$2:$B${NMAX+1},B{r})>1,"Nome repetido (vale a última linha)",'
            f'IF(AND(D{r}<>"",NOT(ISNUMBER(D{r}))),"O preço precisa ser um número",'
            f'IF(AND(ISNUMBER(D{r}),D{r}<0),"Preço não pode ser negativo",""))))))')
check_col(wd, 6, prod_check)
wd.freeze_panes = 'A2'; wd.auto_filter.ref = f'A1:D{NMAX+1}'

# ---------------------------------------------------------------- FICHA TÉCNICA
wf = wb.create_sheet('Ficha técnica')
head(wf, 1, ['Código do produto', 'Produto', 'Código da peça', 'Peça', 'Quantidade'], [20, 42, 18, 42, 13], [False, False, False, False, True])
body_style(wf, 5, text_cols=(1, 3))
note(wf, 'A1', 'Código do produto (igual ao da aba Produtos). Preencha o código OU o nome do produto.')
note(wf, 'B1', 'Nome do produto (igual ao da aba Produtos).')
note(wf, 'C1', 'Código da peça (igual ao da aba Peças). Preencha o código OU o nome da peça.')
note(wf, 'D1', 'Nome da peça (igual ao da aba Peças).')
note(wf, 'E1', 'OBRIGATÓRIO. Quantas unidades da peça entram em 1 produto (inteiro, 1 ou mais).')
dv_num(wf, f'E2:E{NMAX+1}', 'Número inteiro, 1 ou mais', 'Quantidade', 'Digite um número inteiro, 1 ou mais.', minimum=1)
def lst(ws_target, rng, ref, title, msg):
    dv = DataValidation(type='list', formula1=ref, allow_blank=True, errorStyle='warning', errorTitle=title, error=msg, showErrorMessage=True)
    ws_target.add_data_validation(dv); dv.add(rng)
lst(wf, f'A2:A{NMAX+1}', f"='Produtos'!$A$2:$A${NMAX+1}", 'Produto não encontrado', 'Esse código não está na aba Produtos. Confira ou cadastre o produto lá. Continuar mesmo assim?')
lst(wf, f'B2:B{NMAX+1}', f"='Produtos'!$B$2:$B${NMAX+1}", 'Produto não encontrado', 'Esse produto não está na aba Produtos. Confira o nome ou cadastre o produto lá. Continuar mesmo assim?')
lst(wf, f'C2:C{NMAX+1}', f"='Peças'!$A$2:$A${NMAX+1}", 'Peça não encontrada', 'Esse código não está na aba Peças. A linha seria ignorada. Continuar mesmo assim?')
lst(wf, f'D2:D{NMAX+1}', f"='Peças'!$B$2:$B${NMAX+1}", 'Peça não encontrada', 'Essa peça não está na aba Peças. A linha seria ignorada. Cadastre a peça lá primeiro. Continuar mesmo assim?')
def bom_check(r):
    return (f'=IF(COUNTA(A{r}:E{r})=0,"",IF(AND(TRIM(A{r})="",TRIM(B{r})=""),"Falta o produto (código ou nome)",'
            f'IF(AND(TRIM(C{r})="",TRIM(D{r})=""),"Falta a peça (código ou nome)",'
            f'IF(NOT(ISNUMBER(E{r})),"Falta a quantidade (número inteiro)",'
            f'IF(OR(E{r}<1,E{r}<>INT(E{r})),"Quantidade precisa ser inteiro, 1 ou mais",'
            f'IF(AND(C{r}<>"",COUNTIF(\'Peças\'!$A$2:$A${NMAX+1},C{r})=0),"Código da peça não está na aba Peças",'
            f'IF(AND(C{r}="",D{r}<>"",COUNTIF(\'Peças\'!$B$2:$B${NMAX+1},D{r})=0),"Peça não está na aba Peças",'
            f'IF(AND(A{r}<>"",COUNTIF(\'Produtos\'!$A$2:$A${NMAX+1},A{r})=0),"Código do produto não está na aba Produtos",'
            f'IF(AND(A{r}="",B{r}<>"",COUNTIF(\'Produtos\'!$B$2:$B${NMAX+1},B{r})=0),"Produto não está na aba Produtos","")))))))))')
check_col(wf, 7, bom_check, width=46)
wf.freeze_panes = 'A2'; wf.auto_filter.ref = f'A1:E{NMAX+1}'

# destaque em vermelho quando a conferência tem aviso
red = PatternFill('solid', bgColor='FBE4E2', fgColor='FBE4E2')
for sh, last_col, chk in ((wp, 'E', 'G'), (wd, 'D', 'F'), (wf, 'E', 'G')):
    sh.conditional_formatting.add(f'A2:{last_col}{NMAX+1}', FormulaRule(formula=[f'LEN(${chk}2)>0'], fill=red))

# ---------------------------------------------------------------- EXEMPLO
we = wb.create_sheet('Exemplo')
we.sheet_view.showGridLines = False
we['A1'] = 'Exemplo de preenchimento (esta aba NÃO é lida pelo sistema; os dados abaixo são inventados)'; we['A1'].font = Font(name=F, bold=True, size=13, color=DEEP)
def tbl(top, label, titles, rows, widths=None):
    we.cell(row=top, column=1, value=label).font = Font(name=F, bold=True, size=11, color=NAVY)
    for i, t in enumerate(titles, 1):
        c = we.cell(row=top + 1, column=i, value=t); c.font = Font(name=F, bold=True, color='FFFFFF'); c.fill = PatternFill('solid', fgColor=NAVY); c.border = BOX
        c.alignment = Alignment(horizontal='center', wrap_text=True)
    for j, row in enumerate(rows, 2):
        for i, v in enumerate(row, 1):
            c = we.cell(row=top + j, column=i, value=v); c.font = Font(name=F, size=10.5); c.border = BOX
            if isinstance(v, float): c.number_format = '#,##0.00'
    return top + len(rows) + 3
n = tbl(3, 'Aba Peças', ['Código', 'Peça', 'Estoque', 'Mínimo', 'Custo unit. (R$)'], [
    ['P-001', 'Corpo da torneira cromado', 120, 30, 18.5], ['P-002', 'Alavanca', 200, 50, 4.2], ['P-003', 'Vedação de borracha', 500, 100, 0.35]])
n = tbl(n, 'Aba Produtos', ['Código', 'Produto', 'Categoria', 'Preço de venda (R$)'], [
    ['T-100', 'Torneira de mesa para banheiro', 'Torneiras básicas', 89.9], ['T-200', 'Torneira gourmet de parede', 'Torneiras alto padrão', 189.0]])
n = tbl(n, 'Aba Ficha técnica (uma linha para cada peça de cada produto)', ['Código do produto', 'Produto', 'Código da peça', 'Peça', 'Quantidade'], [
    ['T-100', 'Torneira de mesa para banheiro', 'P-001', 'Corpo da torneira cromado', 1], ['T-100', 'Torneira de mesa para banheiro', 'P-002', 'Alavanca', 1],
    ['T-100', 'Torneira de mesa para banheiro', 'P-003', 'Vedação de borracha', 2], ['T-200', 'Torneira gourmet de parede', 'P-001', 'Corpo da torneira cromado', 1]])
for i, w in enumerate([22, 44, 24, 44, 16], 1): we.column_dimensions[L(i)].width = w

# ordem final e cores das abas
wb._sheets = [wb['Leia-me'], wb['Peças'], wb['Produtos'], wb['Ficha técnica'], wb['Exemplo'], wb['Listas']]
for name, col in (('Leia-me', SKY), ('Peças', TEAL), ('Produtos', TEAL), ('Ficha técnica', TEAL), ('Exemplo', 'B8C4CE'), ('Listas', 'B8C4CE')):
    wb[name].sheet_properties.tabColor = col
wb.properties.title = 'Modelo de estoque M&B Metais'; wb.properties.creator = 'M&B Metais'
wb.save('modelos/modelo-estoque-mb-metais.xlsx')
print('ok')
