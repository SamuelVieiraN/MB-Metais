/*
 * Aba "Pedidos": pedidos de clientes com acompanhamento.
 * Quem monta registra a montagem em Produtos (as peças saem e o produto vira "pronto").
 * Aqui o gerente cria o pedido, vê o que já está montado, o que falta e se as peças dão para o que falta,
 * e finaliza: só finaliza com tudo montado, e dá baixa nos produtos prontos.
 * O funcionário acompanha o andamento, sem o nome do cliente.
 */
(function (root) {
  'use strict';

  const App = root.App;
  const L = root.Logic;
  const { esc, int, icons, toast, confirmBox, openModal, $, $$ } = root.UI;

  App.orFilter = App.orFilter || 'abertos';
  // período da lista: base = data do pedido ('date') ou entrega prevista ('due')
  App.orPer = App.orPer || { p: 'todo', from: '', to: '', basis: 'date' };

  const STATUS = {
    aberto: { label: 'Em andamento', pill: 'warn' },
    aguardando_envio: { label: 'Aguardando envio', pill: 'info' },
    enviado: { label: 'Enviado', pill: 'ok' },
    concluido: { label: 'Enviado', pill: 'ok' }, // nome antigo
    cancelado: { label: 'Cancelado', pill: 'bad' },
  };
  const FILTERS = [
    ['abertos', 'Em andamento'],
    ['aguardando', 'Aguardando envio'],
    ['enviados', 'Enviados'],
    ['cancelado', 'Cancelados'],
    ['todos', 'Todos'],
  ];
  const PERIODS = [
    ['todo', 'Todo o período'],
    ['mes', 'Este mês'],
    ['mes_ant', 'Mês passado'],
    ['ano', 'Este ano'],
    ['ano_ant', 'Ano passado'],
    ['custom', 'Escolher datas…'],
  ];
  const pad = (n) => String(n).padStart(2, '0');
  const ymdLocal = (d) => {
    const x = new Date(d);
    return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
  };
  const todayYmd = () => ymdLocal(new Date());
  /** [de, até] em AAAA-MM-DD, ou null para "todo o período". */
  function periodRange() {
    const t = new Date();
    const y = t.getFullYear();
    const m = t.getMonth();
    const f = (yy, mm, dd) => ymdLocal(new Date(yy, mm, dd));
    switch (App.orPer.p) {
      case 'mes': return [f(y, m, 1), f(y, m + 1, 0)];
      case 'mes_ant': return [f(y, m - 1, 1), f(y, m, 0)];
      case 'ano': return [f(y, 0, 1), f(y, 11, 31)];
      case 'ano_ant': return [f(y - 1, 0, 1), f(y - 1, 11, 31)];
      case 'custom': return App.orPer.from || App.orPer.to ? [App.orPer.from || '0000-01-01', App.orPer.to || '9999-12-31'] : null;
      default: return null;
    }
  }
  const inPeriod = (o) => {
    const r = periodRange();
    if (!r) return true;
    const key = App.orPer.basis === 'due' ? o.due : ymdLocal(o.date);
    return !!key && key >= r[0] && key <= r[1];
  };
  const brDate = (ymd) => ymd.split('-').reverse().join('/');
  function periodLabel() {
    const r = periodRange();
    if (!r) return 'todo o período';
    const base = App.orPer.basis === 'due' ? 'entrega' : 'pedido feito';
    if (App.orPer.p === 'custom') return `${base} de ${r[0] === '0000-01-01' ? 'o começo' : brDate(r[0])} até ${r[1] === '9999-12-31' ? 'hoje em diante' : brDate(r[1])}`;
    return `${base}: ${PERIODS.find((x) => x[0] === App.orPer.p)[1].toLowerCase()} (${brDate(r[0])} a ${brDate(r[1])})`;
  }
  const filterOk = (o, f) =>
    f === 'todos' ||
    (f === 'abertos' && o.status === 'aberto') ||
    (f === 'aguardando' && o.status === 'aguardando_envio') ||
    (f === 'enviados' && (o.status === 'enviado' || o.status === 'concluido')) ||
    (f === 'cancelado' && o.status === 'cancelado');
  const dueTxt = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
  const daysUntil = (ymd) => Math.round((Date.parse(ymd + 'T00:00:00Z') - Date.parse(todayYmd() + 'T00:00:00Z')) / 86400000);
  const dueWords = (d) => (d < 0 ? `atrasado ${-d} dia(s)` : d === 0 ? 'é hoje' : d === 1 ? 'amanhã' : `em ${d} dias`);
  const dt = (iso) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  const matches = (o) => filterOk(o, App.orFilter) && inPeriod(o);

  // =====================================================================
  //  Lista
  // =====================================================================
  function cardHtml(o, alloc) {
    const manager = App.isManager();
    const st = STATUS[o.status] || STATUS.aberto;
    const pr = L.orderProgress(o, alloc[o.id], App.state.products, App.state.parts);
    const open = o.status === 'aberto';
    const finished = L.isFinished(o.status);
    const waiting = o.status === 'aguardando_envio';
    const shipped = o.status === 'enviado' || o.status === 'concluido';

    const rows = pr.lines
      .map((l) => {
        const cls = !open ? '' : l.missing === 0 ? 'ok' : l.have > 0 ? 'warn' : 'bad';
        const label = !open ? (shipped ? 'enviado' : finished ? 'separado' : '–') : l.missing === 0 ? 'montado' : l.have > 0 ? `faltam ${int(l.missing)}` : 'não montado';
        return `<tr>
          <td><div class="ord-prod">${l.gone ? '' : `<button type="button" class="guide-btn" data-action="or-guide" data-id="${l.productId}" title="Abrir o guia de montagem deste produto" aria-label="Abrir guia de montagem de ${esc(l.name)}">${icons.file}</button>`}<span>${esc(l.name)}${l.code ? `<br><small class="muted">${esc(l.code)}</small>` : ''}${l.reserved ? ` <span class="pill ready">${int(l.reserved)} reservado${l.reserved === 1 ? '' : 's'}</span>` : ''}${l.gone ? ' <span class="pill bad">produto removido</span>' : ''}</span></div></td>
          <td class="right num">${int(l.qty)}</td>
          <td class="right num"><b>${int(l.have)}</b></td>
          <td class="right"><span class="pill ${cls}">${label}</span></td>
        </tr>`;
      })
      .join('');

    let banner = '';
    if (open) {
      if (pr.gone) banner = `<div class="notice warn">Um dos produtos deste pedido foi removido do sistema. ${manager ? 'Edite o pedido.' : 'Avise o gerente.'}</div>`;
      else if (pr.complete) banner = `<div class="notice ok">${icons.check} <b>Tudo montado.</b> ${manager ? 'Pode finalizar o pedido e dar baixa.' : 'Aguardando o gerente finalizar.'}</div>`;
      else if (pr.buildable) banner = `<div class="notice">Faltam montar <b>${int(pr.missing)}</b> unidade(s). <b>As peças em estoque dão</b> para montar o que falta: registre as montagens em Produtos.</div>`;
      else
        banner = `<div class="notice warn">Faltam montar <b>${int(pr.missing)}</b> unidade(s) e <b>as peças não dão</b> para tudo. Faltam: ${pr.partShortages
          .map((r) => `${esc(r.name)} (${int(r.missing)})`)
          .join(', ')}. Veja a aba Reposição.</div>`;
    }

    if (waiting) {
      const d = o.due ? daysUntil(o.due) : null;
      banner = `<div class="notice ${d !== null && d <= 0 ? 'warn' : 'ok'}">${icons.check} <b>Finalizado, aguardando envio.</b> ${o.due ? `Entrega prevista em ${dueTxt(o.due)} (${dueWords(d)}).` : ''} ${manager ? 'Quando sair para o cliente, marque como enviado.' : 'O gerente marca quando for enviado.'}</div>`;
    }

    const log = (o.log || [])
      .map((e) => `<li><b>${dt(e.at)}</b> · ${esc(e.by || '')} · ${esc(e.action)}${manager && e.detail ? ` — <i>${esc(e.detail)}</i>` : ''}</li>`)
      .join('');
    const actions = [];
    if (open) {
      actions.push(`<button class="btn" data-action="go-tab" data-id="produtos">Ir para Produtos (montar)</button>`);
      if (manager) {
        actions.unshift(`<button class="btn primary" data-action="or-finish" data-id="${o.id}" ${pr.complete ? '' : 'disabled'} title="${pr.complete ? '' : 'Só finaliza com tudo montado'}">Finalizar pedido (dar baixa)</button>`);
        actions.push(`<button class="btn" data-action="or-edit" data-id="${o.id}">Editar</button>`);
        actions.push(`<button class="btn danger" data-action="or-cancel" data-id="${o.id}">Cancelar pedido</button>`);
      }
    }
    if (waiting && manager) actions.push(`<button class="btn primary" data-action="or-ship" data-id="${o.id}">Marcar como enviado</button>`);
    if (shipped && manager) actions.push(`<button class="btn" data-action="or-unship" data-id="${o.id}" title="Use se marcou como enviado por engano">Voltar para aguardando envio</button>`);
    return `<details class="changes rc-card" ${open || waiting ? 'open' : ''}>
      <summary><b>#${o.num}</b> · ${dt(o.date)}${manager && o.customer ? ` · ${esc(o.customer)}` : ''}${o.ref ? ` · ${esc(o.ref)}` : ''}${o.due ? ` · <span class="due">entrega ${dueTxt(o.due)}</span>` : ''}
        <span class="pill ${st.pill}">${st.label}</span>${open ? ` <span class="muted">${int(pr.have)} de ${int(pr.total)} montados</span>` : ''}</summary>
      <div style="padding:0 14px 14px">
        ${open || finished ? `<div class="ord-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${finished ? 100 : pr.pct}"><span class="${pr.complete || finished ? 'full' : ''}" style="width:${finished ? 100 : pr.pct}%"></span></div>` : ''}
        ${banner}
        <div class="table-wrap"><table>
          <thead><tr><th>Produto</th><th class="right">Pedido</th><th class="right">Montados</th><th class="right">Situação</th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
        ${open ? '<p class="hint" style="margin-top:6px">Os produtos montados são repartidos entre os pedidos em andamento, do mais antigo para o mais novo. A conta de peças vale para este pedido sozinho.</p>' : ''}
        <p class="hint" style="margin:10px 0 4px"><b>Registro</b></p>
        <ul class="rc-log">${log}</ul>
        ${actions.length ? `<div class="actions" style="margin-top:10px">${actions.join('')}</div>` : ''}
      </div>
    </details>`;
  }

  /** Faixa de consulta rápida: os 5 pedidos mais recentes (qualquer situação). */
  function recentHtml(orders) {
    const last = [...orders].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 5);
    if (!last.length) return '';
    const manager = App.isManager();
    const rows = last
      .map((o) => {
        const end = (o.log || []).filter((e) => e.action === 'enviado' || e.action === 'voltou para aguardando envio' || e.action === 'finalizado' || e.action === 'cancelado').pop();
        const st = STATUS[o.status] || STATUS.aberto;
        const what = `<ul class="it-list">${o.items.map((i) => `<li><b>${int(i.qty)}×</b> ${esc(i.name)}</li>`).join('')}</ul>`;
        return `<tr>
          <td class="num"><b>#${o.num}</b>${o.ref ? `<br><small class="muted">${esc(o.ref)}</small>` : ''}</td>
          <td>${what}${manager && o.customer ? `<small class="muted">${esc(o.customer)}</small>` : ''}</td>
          <td class="num">${dt(o.date)}</td>
          <td class="num">${o.due ? dueTxt(o.due) : '–'}</td>
          <td><span class="pill ${st.pill}">${st.label}</span></td>
          <td class="num">${o.status !== 'aberto' && end ? `${esc(end.action)} · ${dt(end.at)}` : '–'}</td>
        </tr>`;
      })
      .join('');
    return `<details class="recent" open>
      <summary><b>Últimos 5 pedidos</b> <span class="muted">consulta rápida: o que foi pedido, situação e datas</span></summary>
      <div class="table-wrap"><table>
        <thead><tr><th>Pedido</th><th>O que foi pedido</th><th>Pedido em</th><th>Entrega</th><th>Situação</th><th>Última etapa</th></tr></thead>
        <tbody>${rows}</tbody>
      </table></div>
    </details>`;
  }

  // ---------- lembrete de prazos (só o gerente) ----------
  const alertList = () => (App.isManager() ? L.deadlineAlerts(App.state.orders || [], todayYmd(), 3) : []);
  App.deadlineAlerts = alertList;
  function deadlineBanner() {
    const rows = alertList();
    if (!rows.length) return '';
    const late = rows.filter((r) => r.late).length;
    return `<div class="notice ${late ? 'warn' : ''} dl-banner" role="status">
      <b>${icons.calendar} ${late ? `${int(late)} pedido(s) com prazo vencido` : 'Prazos chegando'}</b>
      <ul class="dl-list">${rows
        .map(({ o, diff }) => `<li><b>#${o.num}</b>${o.customer ? ` · ${esc(o.customer)}` : ''}${o.ref ? ` · ${esc(o.ref)}` : ''} — entrega ${dueTxt(o.due)} (<b>${dueWords(diff)}</b>) · <span class="pill ${o.status === 'aberto' ? 'warn' : 'info'}">${(STATUS[o.status] || STATUS.aberto).label}</span></li>`)
        .join('')}</ul>
    </div>`;
  }
  App.deadlineBanner = deadlineBanner;

  /** Aviso ao entrar: abre uma janela com os prazos vencidos ou próximos (só gerente, uma vez por entrada). */
  App.remindDeadlines = () => {
    const rows = alertList();
    if (!rows.length) return false;
    const late = rows.filter((r) => r.late).length;
    const body = `<p>${late ? `<b>${int(late)} pedido(s) já passaram do prazo de entrega.</b> ` : ''}Estes pedidos precisam de atenção:</p>
      <ul class="dl-list">${rows
        .map(({ o, diff }) => `<li><b>#${o.num}</b>${o.customer ? ` · ${esc(o.customer)}` : ''} — entrega ${dueTxt(o.due)} (<b>${dueWords(diff)}</b>) · ${(STATUS[o.status] || STATUS.aberto).label}</li>`)
        .join('')}</ul>`;
    openModal('Lembrete de prazos de entrega', body, async () => {
      App.orFilter = rows.some((r) => r.o.status === 'aguardando_envio') && !rows.some((r) => r.o.status === 'aberto') ? 'aguardando' : 'abertos';
      App.tab = 'pedidos';
      setTimeout(() => App.render(true), 0);
    }, 'Ver pedidos', { cancelLabel: 'Depois' });
    return true;
  };

  function view() {
    const orders = App.state.orders || [];
    const alloc = L.allocateReady(orders, App.state.products);
    const list = orders.filter(matches);
    const inPer = orders.filter(inPeriod);
    const openN = orders.filter((o) => o.status === 'aberto').length;
    const waitN = orders.filter((o) => o.status === 'aguardando_envio').length;
    const readyN = orders.filter((o) => o.status === 'aberto' && L.orderProgress(o, alloc[o.id], App.state.products, App.state.parts).complete).length;
    const chips = FILTERS.map(([id, label]) => {
      const n = inPer.filter((o) => filterOk(o, id)).length;
      return `<button class="chip ${App.orFilter === id ? 'on' : ''}" data-action="or-filter" data-id="${id}">${label} <span class="chip-n">${int(n)}</span></button>`;
    }).join('');
    const units = list.reduce((s, o) => s + o.items.reduce((a, i) => a + i.qty, 0), 0);
    const per = App.orPer;
    const periodUi = `<div class="or-period">
        <label class="or-per-l">Período
          <select id="or-per" aria-label="Período">${PERIODS.map(([v, l]) => `<option value="${v}" ${per.p === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        </label>
        <label class="or-per-l">Contar por
          <select id="or-basis" aria-label="Contar por">
            <option value="date" ${per.basis === 'date' ? 'selected' : ''}>Data do pedido</option>
            <option value="due" ${per.basis === 'due' ? 'selected' : ''}>Entrega prevista</option>
          </select>
        </label>
        ${per.p === 'custom' ? `<label class="or-per-l">De <input id="or-from" type="date" value="${esc(per.from)}" /></label><label class="or-per-l">Até <input id="or-to" type="date" value="${esc(per.to)}" /></label>` : ''}
      </div>`;
    const manager = App.isManager();
    return `
      <section class="page-head">
        <div>
          <h1>Pedidos</h1>
          <p class="muted">Acompanhe cada pedido: o que já está montado, o que falta e se as peças dão para o que falta. ${
            manager ? 'Quando tudo estiver montado, finalize o pedido para dar baixa nos produtos.' : 'Monte os produtos pela aba Produtos; o gerente finaliza o pedido.'
          }</p>
        </div>
        <div class="actions">${manager ? `<button class="btn primary" data-action="or-new">${icons.plus} Novo pedido</button>` : ''}</div>
      </section>
      <div class="kpis">
        <div class="kpi"><div class="label">Em andamento</div><div class="value">${int(openN)}</div></div>
        <div class="kpi ${readyN ? 'ok' : ''}"><div class="label">Prontos para finalizar</div><div class="value">${int(readyN)}</div></div>
        <div class="kpi ${waitN ? 'warn' : ''}"><div class="label">Aguardando envio</div><div class="value">${int(waitN)}</div></div>
      </div>
      ${deadlineBanner()}
      ${recentHtml(orders)}
      <div class="or-toolbar">
        <div class="chips" role="group" aria-label="Filtrar pedidos">${chips}</div>
        ${periodUi}
      </div>
      <p class="or-summary muted"><b>${int(list.length)}</b> pedido(s) · <b>${int(units)}</b> unidade(s) · ${esc(periodLabel())}</p>
      <div id="or-list">${list.length ? list.map((o) => cardHtml(o, alloc)).join('') : `<p class="empty">Nenhum pedido neste filtro${periodRange() ? ' e período' : ''}.</p>`}</div>`;
  }

  // =====================================================================
  //  Formulário (novo / editar)
  // =====================================================================
  function rowHtml(item) {
    const opts = App.state.products
      .map((p) => `<option value="${p.id}" ${item && item.productId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`)
      .join('');
    return `<div class="bom-row">
      <select name="orProd" aria-label="Produto">${opts}</select>
      <input name="orQty" type="number" min="1" step="1" inputmode="numeric" value="${item ? item.qty : 1}" aria-label="Quantidade" />
      <button type="button" class="icon-btn" data-action="or-del-row" aria-label="Remover produto">${icons.x}</button>
    </div>`;
  }

  function openForm(order) {
    if (!App.isManager()) return;
    if (!App.state.products.length) {
      toast('Cadastre os produtos antes de criar um pedido.', 'error');
      return;
    }
    const editing = !!order;
    const rows = (editing ? order.items : [null]).map(rowHtml).join('');
    const body = `
      <label>Cliente
        <input name="customer" type="text" maxlength="80" placeholder="Nome do cliente" value="${editing ? esc(order.customer) : ''}" />
      </label>
      <label>Referência do pedido (opcional)
        <input name="ref" type="text" maxlength="60" placeholder="Ex.: Pedido 1234" value="${editing ? esc(order.ref) : ''}" />
      </label>
      <label>Prazo de entrega ao cliente (opcional)
        <input name="due" type="date" value="${editing && order.due ? esc(order.due) : ''}" />
      </label>
      <div>
        <strong style="font-size:.9rem">Produtos e quantidades</strong>
        <div id="or-rows" style="margin-top:6px">${rows}</div>
        <button type="button" class="btn small" data-action="or-add-row">${icons.plus} Adicionar produto</button>
      </div>
      <p class="hint">O nome do cliente só o gerente vê. O funcionário acompanha o pedido pelo número e pelos produtos.</p>`;
    openModal(
      editing ? `Editar pedido #${order.num}` : 'Novo pedido',
      body,
      async (fd) => {
        const ids = fd.getAll('orProd');
        const qtys = fd.getAll('orQty');
        const merged = {};
        for (let i = 0; i < ids.length; i++) {
          const q = Math.floor(Number(qtys[i]));
          if (!(q > 0)) return { error: 'Todo produto do pedido precisa de quantidade maior que zero.' };
          merged[ids[i]] = (merged[ids[i]] || 0) + q;
        }
        const items = Object.keys(merged).map((productId) => ({ productId, qty: merged[productId] }));
        if (!items.length) return { error: 'Adicione ao menos um produto.' };
        const payload = { customer: String(fd.get('customer') || ''), ref: String(fd.get('ref') || ''), due: String(fd.get('due') || ''), items };
        if (editing) await App.commit(() => App.store.editOrder(order.id, payload));
        else await App.commit(() => App.store.createOrder(payload));
        toast(editing ? 'Pedido atualizado.' : 'Pedido criado.');
      },
      editing ? 'Salvar alterações' : 'Criar pedido',
      { wide: true, noFocus: true }
    );
  }

  // =====================================================================
  //  Ações
  // =====================================================================
  const find = (id) => (App.state.orders || []).find((o) => o.id === id);

  Object.assign(App.actions, {
    'or-new': () => openForm(null),
    'or-guide': (id) => App.openGuide(id),
    'or-edit': (id) => {
      const o = find(id);
      if (o && o.status === 'aberto') openForm(o);
    },
    'or-filter': (id) => {
      App.orFilter = id;
      App.render();
    },
    'or-ship': async (id) => {
      const o = find(id);
      if (!o || !App.isManager()) return;
      if (!(await confirmBox(`Marcar o pedido #${o.num} como enviado?`, 'Marcar como enviado'))) return;
      try {
        await App.commit(() => App.store.shipOrder(id, true));
        toast('Pedido marcado como enviado.');
      } catch (e) {
        toast(e.message, 'error');
      }
    },
    'or-unship': async (id) => {
      const o = find(id);
      if (!o || !App.isManager()) return;
      if (!(await confirmBox(`Voltar o pedido #${o.num} para "Aguardando envio"?`, 'Voltar'))) return;
      try {
        await App.commit(() => App.store.shipOrder(id, false));
        toast('Pedido voltou para aguardando envio.');
      } catch (e) {
        toast(e.message, 'error');
      }
    },
    'or-add-row': () => $('#or-rows', $('#modal')).insertAdjacentHTML('beforeend', rowHtml(null)),
    'or-del-row': (id, btn) => {
      if ($$('.bom-row', $('#or-rows', $('#modal'))).length > 1) btn.closest('.bom-row').remove();
    },
    'go-tab': (id) => {
      App.tab = id;
      App.render(true);
      window.scrollTo({ top: 0 });
    },
    'or-finish': async (id) => {
      const o = find(id);
      if (!o || !App.isManager()) return;
      const total = o.items.reduce((s, i) => s + i.qty, 0);
      if (!(await confirmBox(`Finalizar o pedido #${o.num}? Saem dos produtos montados ${int(total)} unidade(s) em ${o.items.length} produto(s) e o pedido fica aguardando envio.`, 'Finalizar e dar baixa'))) return;
      try {
        await App.commit(() => App.store.finishOrder(id));
        toast('Pedido finalizado: baixa dada e agora aguardando envio.');
      } catch (e) {
        toast(e.message, 'error');
      }
    },
    'or-cancel': (id) => {
      const o = find(id);
      if (!o || !App.isManager()) return;
      openModal(
        `Cancelar pedido #${o.num}`,
        `<p>O pedido fica registrado como <b>Cancelado</b>. Os produtos montados continuam no estoque de prontos.</p>
         <label>Motivo (obrigatório)
           <input name="reason" type="text" maxlength="120" placeholder="Ex.: cliente desistiu" />
         </label>`,
        async (fd) => {
          const reason = String(fd.get('reason') || '').trim();
          if (!reason) return { error: 'Informe o motivo do cancelamento.' };
          await App.commit(() => App.store.cancelOrder(id, reason));
          toast('Pedido cancelado. O registro foi mantido.');
        },
        'Cancelar pedido'
      );
    },
  });

  // período: muda e redesenha só a lista
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (!t || !t.id || !/^or-(per|basis|from|to)$/.test(t.id)) return;
    if (t.id === 'or-per') {
      App.orPer.p = t.value;
      if (t.value !== 'custom') App.orPer.from = App.orPer.to = '';
    } else if (t.id === 'or-basis') App.orPer.basis = t.value;
    else if (t.id === 'or-from') App.orPer.from = t.value;
    else if (t.id === 'or-to') App.orPer.to = t.value;
    App.render();
  });

  App.registerTab({ id: 'pedidos', label: 'Pedidos', order: 31, view });
})(typeof self !== 'undefined' ? self : this);
