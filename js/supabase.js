/*
 * Conexão com o Supabase usando só fetch (sem bibliotecas):
 *   - SupabaseAuth: login por e-mail e senha, sessão guardada no navegador.
 *   - createSupabaseStore: mesmas funções do armazenamento local, mas no banco online.
 * As regras de segurança ficam NO BANCO (supabase/schema.sql), não aqui.
 */
(function (root) {
  'use strict';

  const cfg = root.APP_CONFIG || {};
  const enabled = !!(cfg.supabaseUrl && cfg.supabaseAnonKey);
  const base = String(cfg.supabaseUrl || '').replace(/\/+$/, '');
  const anon = cfg.supabaseAnonKey || '';
  const SESSION_KEY = 'estoque-torneiras:sb-session';
  const BUCKET = 'fotos';

  let session = null;
  let onSessionLost = () => {};

  function loadSession() {
    try {
      session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    } catch (e) {
      session = null;
    }
  }
  function saveSession(s) {
    session = s;
    try {
      if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
      else localStorage.removeItem(SESSION_KEY);
    } catch (e) {
      /* a sessão vale até recarregar */
    }
  }

  function toSession(r) {
    return {
      access_token: r.access_token,
      refresh_token: r.refresh_token,
      expires_at: r.expires_at || Math.floor(Date.now() / 1000) + (r.expires_in || 3600),
      user: { id: r.user && r.user.id, email: r.user && r.user.email },
    };
  }

  function friendly(status, body) {
    const msg = body && (body.message || body.msg || body.error_description || body.error);
    const code = body && (body.code || body.error_code);
    if (status === 401 || (msg && /jwt/i.test(msg))) return 'Sua sessão expirou. Entre de novo.';
    if (code === '23503') return 'Não dá para excluir: este item está em uso.';
    if (code === '23505') return 'Já existe um item com esse código.';
    if (code === '22P02') return 'Algum dos dados está em formato inválido.';
    if (msg) return String(msg);
    return `Erro inesperado do servidor (${status}).`;
  }

  // uma renovação por vez (várias chamadas em paralelo não disputam o mesmo refresh_token)
  let refreshing = null;
  async function refreshIfNeeded() {
    if (!session) return;
    if (session.expires_at - 60 > Date.now() / 1000) return;
    if (!refreshing) {
      refreshing = doRefresh().finally(() => {
        refreshing = null;
      });
    }
    return refreshing;
  }
  async function doRefresh() {
    let res;
    try {
      res = await fetch(`${base}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { apikey: anon, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: session.refresh_token }),
      });
    } catch (e) {
      // sem internet (ou Safari "Load failed"): mantém a sessão guardada, o app tenta de novo depois
      throw new Error('Sem conexão com o servidor. Confira a internet e tente de novo.');
    }
    if (!res.ok) {
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        saveSession(null);
        onSessionLost();
        throw new Error('Sua sessão expirou. Entre de novo.');
      }
      throw new Error('Sem conexão com o servidor: o serviço está instável. Tente de novo em instantes.');
    }
    saveSession(toSession(await res.json()));
  }

  /** Chamada ao servidor. path começa com /rest/v1/... ou /storage/v1/... */
  async function api(path, opts) {
    opts = opts || {};
    await refreshIfNeeded();
    const headers = {
      apikey: anon,
      // chaves novas (sb_publishable_...) não são JWT: só vão no cabeçalho apikey
      ...(session ? { Authorization: `Bearer ${session.access_token}` } : anon.startsWith('eyJ') ? { Authorization: `Bearer ${anon}` } : {}),
      ...(opts.headers || {}),
    };
    let body = opts.body;
    if (body !== undefined && !(body instanceof Blob) && typeof body !== 'string') {
      body = JSON.stringify(body);
      headers['Content-Type'] = 'application/json';
    }
    let res;
    try {
      res = await fetch(base + path, { method: opts.method || 'GET', headers, body });
    } catch (e) {
      throw new Error('Sem conexão com o servidor. Confira a internet e tente de novo.');
    }
    const text = await res.text();
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch (e) {
        json = null;
      }
    }
    if (!res.ok) {
      if (res.status === 401 && session) {
        saveSession(null);
        onSessionLost();
      }
      throw new Error(friendly(res.status, json));
    }
    return json;
  }

  const rpc = (fn, args) => api(`/rest/v1/rpc/${fn}`, { method: 'POST', body: args || {} });

  /** Lê uma tabela inteira, de 1000 em 1000 (limite padrão do servidor). */
  async function getAll(table, query) {
    const out = [];
    for (let offset = 0; ; offset += 1000) {
      const rows = await api(`/rest/v1/${table}?${query}&limit=1000&offset=${offset}`);
      out.push(...rows);
      if (rows.length < 1000) break;
    }
    return out;
  }

  const receiptRows = (items) =>
    items.map((i) => ({
      part_id: i.partId,
      expected: i.expected === null || i.expected === undefined || i.expected === '' ? null : Math.floor(Number(i.expected)),
      received: Math.floor(Number(i.received)),
      unit_cost: i.unitCost === null || i.unitCost === undefined || i.unitCost === '' || !Number.isFinite(Number(i.unitCost)) ? null : Number(i.unitCost),
    }));

  const orderRows = (items) => items.map((i) => ({ product_id: i.productId, qty: Math.floor(Number(i.qty)) }));

  // ---------------- login ----------------
  async function fetchProfile(userId) {
    const rows = await api(`/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=id,name,role,active`);
    return rows && rows[0];
  }

  async function userFromSession() {
    const p = await fetchProfile(session.user.id);
    if (!p) return { ok: false, error: 'Seu usuário ainda não tem perfil no sistema. Fale com o gerente.' };
    if (!p.active) return { ok: false, error: 'Seu acesso está desativado. Fale com o gerente.' };
    if (p.role === 'cliente') {
      return { ok: false, error: 'Esta conta ainda não tem acesso ao sistema da empresa. Se você é cliente, entre pela loja online (/loja). Se é da equipe, peça ao gerente para liberar o seu acesso.' };
    }
    return { ok: true, user: { id: p.id, email: session.user.email, name: p.name || session.user.email, role: p.role } };
  }

  // ---------------- verificação em 2 etapas (TOTP) ----------------
  function decodeAal(token) {
    try {
      const b64 = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
      return JSON.parse(atob(b64)).aal || 'aal1';
    } catch (e) {
      return 'aal1';
    }
  }

  function mfaFriendly(status, body) {
    const msg = String((body && (body.message || body.msg || body.error_description || body.error)) || '');
    if (/invalid totp|invalid.*code|mfa.*verification.*failed/i.test(msg)) return 'Código incorreto ou vencido. Confira o app autenticador e tente de novo.';
    if (status === 401 || status === 403) return 'Sua sessão expirou. Entre de novo.';
    if (status === 429) return 'Muitas tentativas. Aguarde um minuto e tente de novo.';
    return msg || `Erro inesperado do servidor (${status}).`;
  }

  async function authApi(path, opts) {
    opts = opts || {};
    let res;
    try {
      res = await fetch(base + path, {
        method: opts.method || 'GET',
        headers: { apikey: anon, 'Content-Type': 'application/json', Authorization: `Bearer ${opts.token}` },
        body: opts.body ? JSON.stringify(opts.body) : undefined,
      });
    } catch (e) {
      throw new Error('Sem conexão com o servidor. Confira a internet e tente de novo.');
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(mfaFriendly(res.status, json));
    return json;
  }

  async function verifiedFactors(token) {
    const u = await authApi('/auth/v1/user', { token });
    return (u.factors || []).filter((f) => f.status === 'verified' && f.factor_type === 'totp');
  }

  let pendingMfa = null; // senha certa, falta o código: a sessão ainda não é guardada

  async function mfaChallengeVerify(token, factorId, code) {
    const ch = await authApi(`/auth/v1/factors/${factorId}/challenge`, { method: 'POST', token });
    return authApi(`/auth/v1/factors/${factorId}/verify`, {
      method: 'POST',
      token,
      body: { challenge_id: ch.id, code: String(code || '').replace(/\D/g, '') },
    });
  }

  const SupabaseAuth = {
    isDemo: false,
    onSessionLost(fn) {
      onSessionLost = fn;
    },
    async current() {
      loadSession();
      if (!session) return null;
      try {
        await refreshIfNeeded();
        if (decodeAal(session.access_token) !== 'aal2' && (await verifiedFactors(session.access_token)).length) {
          saveSession(null); // tem 2 etapas ativa e esta sessão não passou por ela
          return null;
        }
        const r = await userFromSession();
        if (!r.ok) {
          saveSession(null);
          return null;
        }
        return r.user;
      } catch (e) {
        if (/conexão|instável/i.test(e.message)) throw e;
        saveSession(null);
        return null;
      }
    },
    async signIn(email, password) {
      const e = String(email || '').trim();
      if (!e || !password) return { ok: false, error: 'Informe e-mail e senha.' };
      let res;
      try {
        res = await fetch(`${base}/auth/v1/token?grant_type=password`, {
          method: 'POST',
          headers: { apikey: anon, 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: e, password }),
        });
      } catch (err) {
        return { ok: false, error: 'Sem conexão com o servidor. Confira a internet e tente de novo.' };
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        const bad = res.status === 400 || res.status === 422;
        return { ok: false, error: bad ? 'E-mail ou senha incorretos.' : friendly(res.status, json) };
      }
      const first = toSession(json);
      try {
        const factors = await verifiedFactors(first.access_token);
        if (factors.length && decodeAal(first.access_token) !== 'aal2') {
          pendingMfa = { session: first, factorId: factors[0].id };
          return { ok: false, mfa: true };
        }
      } catch (err) {
        return { ok: false, error: err.message };
      }
      saveSession(first);
      try {
        const r = await userFromSession();
        if (!r.ok) {
          saveSession(null);
          return r;
        }
        return r;
      } catch (err) {
        saveSession(null);
        return { ok: false, error: err.message };
      }
    },
    async verifyMfa(code) {
      if (!pendingMfa) return { ok: false, error: 'Entre de novo com e-mail e senha.' };
      try {
        const r = await mfaChallengeVerify(pendingMfa.session.access_token, pendingMfa.factorId, code);
        pendingMfa = null;
        saveSession(toSession(r));
        const u = await userFromSession();
        if (!u.ok) saveSession(null);
        return u;
      } catch (err) {
        return { ok: false, error: err.message };
      }
    },
    cancelMfa() {
      pendingMfa = null;
    },
    mfa: {
      async list() {
        await refreshIfNeeded();
        return verifiedFactors(session.access_token);
      },
      async enroll() {
        await refreshIfNeeded();
        const r = await authApi('/auth/v1/factors', {
          method: 'POST',
          token: session.access_token,
          body: { factor_type: 'totp', issuer: 'M&B Metais', friendly_name: 'Celular ' + new Date().toISOString().slice(0, 16) },
        });
        return { id: r.id, qr: r.totp && r.totp.qr_code, secret: r.totp && r.totp.secret };
      },
      async confirm(factorId, code) {
        const r = await mfaChallengeVerify(session.access_token, factorId, code);
        saveSession(toSession(r)); // a sessão passa a valer como "2 etapas"
      },
      async disable(factorId) {
        await refreshIfNeeded();
        await authApi(`/auth/v1/factors/${encodeURIComponent(factorId)}`, { method: 'DELETE', token: session.access_token });
      },
    },
    async signOut() {
      const token = session && session.access_token;
      saveSession(null);
      if (token) {
        try {
          await fetch(`${base}/auth/v1/logout?scope=local`, { method: 'POST', headers: { apikey: anon, Authorization: `Bearer ${token}` } });
        } catch (e) {
          /* sair localmente já basta */
        }
      }
    },
  };

  // ---------------- dados ----------------
  function createSupabaseStore(getUser) {
    const isManager = () => (getUser() || {}).role === 'gerente';
    const publicUrl = (path) => `${base}/storage/v1/object/public/${BUCKET}/${path}`;
    const pathFromUrl = (url) => {
      const marker = `/object/public/${BUCKET}/`;
      const i = String(url || '').indexOf(marker);
      return i < 0 ? null : url.slice(i + marker.length);
    };

    return {
      kind: 'supabase',

      async load() {
        const manager = isManager();
        const [parts, products, bom, moves, costs, prices, counts, receipts, plog, orders, rlog] = await Promise.all([
          getAll('parts', 'select=id,code,name,stock,min,photo_url&order=name.asc,id.asc'),
          getAll('products', 'select=id,code,name,category,photo_url,photos,guide,ready&order=name.asc,id.asc'),
          getAll('bom', 'select=product_id,part_id,qty&order=product_id.asc,part_id.asc'),
          api('/rest/v1/rpc/list_movements', { method: 'POST', body: { p_limit: 500 } }),
          manager ? getAll('part_costs', 'select=part_id,cost&order=part_id.asc') : [],
          manager ? getAll('product_prices', 'select=product_id,price&order=product_id.asc') : [],
          api('/rest/v1/rpc/list_counts', { method: 'POST', body: { p_limit: 30 } }),
          api('/rest/v1/rpc/list_receipts', { method: 'POST', body: { p_limit: 100 } }),
          manager ? api('/rest/v1/rpc/list_price_log', { method: 'POST', body: { p_limit: 300 } }) : [],
          api('/rest/v1/rpc/list_orders', { method: 'POST', body: { p_limit: 300 } }),
          api('/rest/v1/rpc/list_ready_log', { method: 'POST', body: { p_limit: 100 } }),
        ]);
        const costOf = {};
        costs.forEach((c) => (costOf[c.part_id] = Number(c.cost)));
        const priceOf = {};
        prices.forEach((p) => (priceOf[p.product_id] = Number(p.price)));
        const bomOf = {};
        bom.forEach((b) => (bomOf[b.product_id] = (bomOf[b.product_id] || []).concat({ partId: b.part_id, qty: b.qty })));
        return {
          parts: parts.map((p) => ({
            id: p.id,
            code: p.code || '',
            name: p.name,
            stock: p.stock,
            min: p.min,
            cost: costOf[p.id] || 0,
            photo: p.photo_url || undefined,
          })),
          products: products.map((p) => ({
            id: p.id,
            code: p.code || '',
            name: p.name,
            category: p.category,
            price: priceOf[p.id] || 0,
            photos: Array.isArray(p.photos) && p.photos.length ? p.photos : p.photo_url ? [p.photo_url] : [],
            photo: p.photo_url || undefined,
            guide: Array.isArray(p.guide) ? p.guide : [],
            ready: p.ready || 0,
            bom: bomOf[p.id] || [],
          })),
          orders: (orders || []).map((o) => ({
            id: o.id,
            num: o.num,
            date: o.created_at,
            updatedAt: o.updated_at,
            who: o.user_name,
            customer: o.customer,
            ref: o.ref,
            due: o.due_date || '',
            status: o.status,
            items: (o.items || []).map((i) => ({ productId: i.product_id, name: i.name, code: i.code || '', qty: i.qty, reserved: i.reserved || 0 })),
            log: o.log || [],
          })),
          readyLog: (rlog || []).map((l) => ({ id: l.id, date: l.created_at, productId: l.product_id, name: l.product_name, delta: l.delta, kind: l.kind, note: l.note || '', who: l.user_name })),
          priceLog: (plog || []).map((l) => ({
            id: l.id,
            date: l.created_at,
            kind: l.kind,
            itemId: l.item_id,
            name: l.item_name,
            oldValue: l.old_value === null ? null : Number(l.old_value),
            newValue: Number(l.new_value),
            source: l.source,
            detail: l.detail || '',
            who: l.user_name,
          })),
          movements: moves.map((m) => ({
            id: m.id,
            date: m.created_at,
            partId: m.part_id,
            partName: m.part_name,
            type: m.type,
            qty: m.qty,
            note: m.note,
            role: m.user_role,
            who: m.user_name,
            reverts: m.reverts || null,
            revertedBy: m.reverted_by || null,
            origin: m.origin || '',
          })),
          receipts: (receipts || []).map((r) => ({
            id: r.id,
            num: r.num,
            date: r.created_at,
            updatedAt: r.updated_at,
            who: r.user_name,
            ref: r.ref,
            supplier: r.supplier,
            status: r.status,
            items: (r.items || []).map((i) => ({ partId: i.part_id, name: i.name, code: i.code || '', expected: i.expected === undefined ? null : i.expected, received: i.received, unitCost: i.unit_cost === undefined || i.unit_cost === null ? null : Number(i.unit_cost) })),
            log: r.log || [],
          })),
          counts: (counts || []).map((c) => ({
            id: c.id,
            date: c.created_at,
            who: c.user_name,
            note: c.note,
            status: c.status,
            items: (c.items || []).map((i) => ({ partId: i.part_id, name: i.name, code: i.code || '', system: i.system, counted: i.counted })),
            reviewedBy: c.reviewed_by_name,
            reviewedAt: c.reviewed_at,
          })),
        };
      },

      async saveParts(items, note) {
        await rpc('save_parts', { items, p_note: note || 'Ajuste manual' });
      },
      async saveProducts(items) {
        await rpc('save_products', { items });
      },
      async deletePart(id) {
        await api(`/rest/v1/parts?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      },
      async deleteProduct(id) {
        await api(`/rest/v1/products?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
      },
      async move({ partId, type, qty, note, unitCost }) {
        await rpc('apply_movement', {
          p_part: partId,
          p_type: type,
          p_qty: Math.floor(Number(qty)),
          p_note: note || '',
          p_unit_cost: unitCost === undefined ? null : unitCost,
        });
      },
      async produce(productId, qty) {
        await rpc('apply_production', { p_product: productId, p_qty: Math.floor(Number(qty)) });
      },

      /** photo: { blob } para trocar, ou null para remover. oldUrl: foto atual (para limpar). */
      async setPhoto(kind, id, photo, oldUrl) {
        let url = null;
        let newPath = null;
        if (photo && photo.blob) {
          const path = `${kind}s/${id}-${Date.now()}.jpg`;
          await api(`/storage/v1/object/${BUCKET}/${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'false' },
            body: photo.blob,
          });
          url = publicUrl(path);
          newPath = path;
        }
        try {
          await rpc('set_photo', { p_kind: kind, p_id: id, p_url: url });
        } catch (e) {
          if (newPath) {
            try {
              await api(`/storage/v1/object/${BUCKET}/${newPath}`, { method: 'DELETE' });
            } catch (e2) {
              /* sobra um arquivo; não atrapalha */
            }
          }
          throw e;
        }
        const old = pathFromUrl(oldUrl);
        if (old) {
          try {
            await api(`/storage/v1/object/${BUCKET}/${old}`, { method: 'DELETE' });
          } catch (e) {
            /* sobra um arquivo no armazenamento; não atrapalha */
          }
        }
      },

      /** Produto: acrescenta uma foto (até 6). photo: { blob } */
      async addPhoto(id, photo) {
        const path = `products/${id}-${Date.now()}.jpg`;
        await api(`/storage/v1/object/${BUCKET}/${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'false' },
          body: photo.blob,
        });
        try {
          await rpc('add_product_photo', { p_id: id, p_url: publicUrl(path) });
        } catch (e) {
          try {
            await api(`/storage/v1/object/${BUCKET}/${path}`, { method: 'DELETE' });
          } catch (e2) {
            /* sobra um arquivo; não atrapalha */
          }
          throw e;
        }
      },
      async removePhoto(id, url) {
        await rpc('remove_product_photo', { p_id: id, p_url: url });
        const old = pathFromUrl(url);
        if (old) {
          try {
            await api(`/storage/v1/object/${BUCKET}/${old}`, { method: 'DELETE' });
          } catch (e) {
            /* sobra um arquivo no armazenamento; não atrapalha */
          }
        }
      },
      async coverPhoto(id, url) {
        await rpc('cover_product_photo', { p_id: id, p_url: url });
      },

      async reverse(id) {
        await rpc('reverse_movement', { p_id: id });
      },
      async submitCount(items, note) {
        await rpc('submit_count', {
          p_items: items.map((i) => ({ part_id: i.partId, counted: Math.floor(Number(i.counted)) })),
          p_note: note || '',
        });
      },
      async reviewCount(id, approve) {
        await rpc('review_count', { p_id: id, p_approve: !!approve });
      },

      async createReceipt({ ref, items, supplier }) {
        await rpc('create_receipt', { p_ref: ref || '', p_items: receiptRows(items), p_supplier: supplier || '' });
      },
      async approveReceipt(id) {
        await rpc('approve_receipt', { p_id: id });
      },
      async editReceipt(id, { ref, items, supplier, reason }) {
        await rpc('edit_receipt', { p_id: id, p_ref: ref || '', p_items: receiptRows(items), p_supplier: supplier || '', p_reason: reason || '' });
      },
      async deleteReceipt(id, reason) {
        await rpc('delete_receipt', { p_id: id, p_reason: reason || '' });
      },

      async createOrder({ customer, ref, items, due }) {
        const body = { p_customer: customer || '', p_ref: ref || '', p_items: orderRows(items) };
        if (due) body.p_due = due;
        await rpc('create_order', body);
      },
      async editOrder(id, { customer, ref, items, due }) {
        const body = { p_id: id, p_customer: customer || '', p_ref: ref || '', p_items: orderRows(items) };
        if (due) body.p_due = due;
        await rpc('edit_order', body);
      },
      async finishOrder(id) {
        await rpc('finish_order', { p_id: id });
      },
      async shipOrder(id, shipped) {
        await rpc('ship_order', { p_id: id, p_shipped: shipped !== false });
      },
      async adjustReady(productId, delta, note, kind) {
        await rpc('adjust_ready', { p_product: productId, p_delta: Math.trunc(Number(delta)), p_note: note || '', p_kind: kind === 'venda' ? 'venda' : 'ajuste' });
      },
      async unassembleProduct(productId, qty, note) {
        await rpc('unassemble_product', { p_product: productId, p_qty: Math.trunc(Number(qty)), p_note: note || '' });
      },
      async reserveOrderItem(orderId, productId, qty) {
        await rpc('reserve_order_item', { p_order: orderId, p_product: productId, p_qty: Math.trunc(Number(qty)) });
      },
      async cancelOrder(id, reason) {
        await rpc('cancel_order', { p_id: id, p_reason: reason || '' });
      },

      async listUsers() {
        return (await rpc('list_users')) || [];
      },
      async setUser(id, role, active, name) {
        await rpc('set_user', { p_id: id, p_role: role, p_active: active, p_name: name || null });
      },

      // ----- loja online (só gerente) -----
      async listCatalog() {
        return (await rpc('list_catalog')) || [];
      },
      async saveCatalog(items) {
        await rpc('save_catalog', { p_items: items });
      },
      async listRequests() {
        return (await rpc('list_requests', { p_limit: 200 })) || [];
      },
      async approveRequest(id, due) {
        const body = { p_id: id };
        if (due) body.p_due = due;
        return rpc('approve_request', body);
      },
      async rejectRequest(id, reason) {
        await rpc('reject_request', { p_id: id, p_reason: reason || '' });
      },
      async listCustomers() {
        return (await rpc('list_customers')) || [];
      },
      async setCustomerActive(id, active) {
        await rpc('set_customer_active', { p_id: id, p_active: !!active });
      },
      async listAudit() {
        return (await rpc('list_audit', { p_limit: 200 })) || [];
      },
      async purgeAudit(months) {
        return Number(await rpc('purge_audit', { p_months: months || 12 })) || 0;
      },
    };
  }

  root.SupabaseAuth = SupabaseAuth;
  root.createSupabaseStore = createSupabaseStore;
  root.supabaseEnabled = enabled;
})(typeof self !== 'undefined' ? self : this);
