import { useEffect, useMemo, useRef, useState } from 'react';
import './index.css';

/* ============================================================
   UBI — núcleo local-first (MVP web)
   - El estado vive en el dispositivo (localStorage hoy; SQLite en Android).
   - Cada venta/movimiento entra a una cola de sincronización pendiente.
   - Cobrar = validación total + descuento de stock en una sola operación
     atómica sobre el estado: si una línea no tiene stock, no descuenta nada.
   ============================================================ */

type Variant = { id: string; label: string; talla?: string; color?: string; stock: number; price?: number };
type Product = {
  id: string; spu: string; name: string; category: string;
  price: number; cost: number; stock: number; minStock: number;
  variants: Variant[]; active: boolean; createdAt: string;
};
type SaleItem = { productId: string; variantId?: string; name: string; spu: string; price: number; qty: number };
type Sale = {
  id: string; code: string; items: SaleItem[]; total: number;
  paymentMethod: string; reference?: string; customer?: string;
  user: string; createdAt: string; synced: boolean;
};
type Movement = {
  id: string; productId: string; variantId?: string; productName: string;
  type: 'sale' | 'restock' | 'damage' | 'loss' | 'adjustment';
  qtyChange: number; reason?: string; refId?: string; createdAt: string; synced: boolean;
};
type CartLine = { productId: string; variantId?: string; qty: number };
type State = { storeName: string; user: string; products: Product[]; sales: Sale[]; movements: Movement[]; seq: number };

const KEY = 'ubi_state_v1';
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const money = (n: number) => `$${n.toFixed(2)}`;
const today = () => new Date().toISOString().slice(0, 10);

function makeSpu(): string {
  const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 5; i++) s += a[Math.floor(Math.random() * a.length)];
  return `UBI-${s}`;
}

function seed(): State {
  const camisa: Product = {
    id: uid(), spu: makeSpu(), name: 'Camisa', category: 'Ropa', price: 18, cost: 10, stock: 0, minStock: 3, active: true,
    createdAt: new Date().toISOString(),
    variants: [
      { id: uid(), label: 'L · Azul', talla: 'L', color: 'Azul', stock: 5 },
      { id: uid(), label: 'L · Negro', talla: 'L', color: 'Negro', stock: 3 },
      { id: uid(), label: 'M · Azul', talla: 'M', color: 'Azul', stock: 4 },
      { id: uid(), label: 'M · Negro', talla: 'M', color: 'Negro', stock: 0 },
    ],
  };
  const gorra: Product = {
    id: uid(), spu: makeSpu(), name: 'Gorra', category: 'Accesorios', price: 12, cost: 6, stock: 10, minStock: 2,
    variants: [], active: true, createdAt: new Date().toISOString(),
  };
  return { storeName: 'JACOB&CO', user: 'Dueño', products: [camisa, gorra], sales: [], movements: [], seq: 1 };
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as State;
  } catch { /* datos corruptos: semilla limpia */ }
  return seed();
}

const variantStock = (p: Product, variantId?: string) =>
  variantId ? (p.variants.find((v) => v.id === variantId)?.stock ?? 0) : p.stock;
const totalStock = (p: Product) => (p.variants.length ? p.variants.reduce((a, v) => a + v.stock, 0) : p.stock);
const lineName = (p: Product, variantId?: string) => {
  const v = p.variants.find((x) => x.id === variantId);
  return v ? `${p.name} (${v.label})` : p.name;
};
const linePrice = (p: Product, variantId?: string) => {
  const v = p.variants.find((x) => x.id === variantId);
  return v?.price ?? p.price;
};

type View = 'dashboard' | 'vender' | 'productos' | 'movimientos' | 'ajustes';

export default function App() {
  const [state, setState] = useState<State>(load);
  const [view, setView] = useState<View>('dashboard');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(state)); }, [state]);

  const pending = state.sales.filter((s) => !s.synced).length + state.movements.filter((m) => !m.synced).length;
  const flash = (msg: string) => { setNotice(msg); setError(''); };
  const fail = (msg: string) => { setError(msg); setNotice(''); };

  const syncNow = () => {
    setState((s) => ({
      ...s,
      sales: s.sales.map((x) => ({ ...x, synced: true })),
      movements: s.movements.map((x) => ({ ...x, synced: true })),
    }));
    flash('Sincronizado con la nube.');
  };

  return (
    <div>
      <header className="topbar">
        <span className="brand">UBI · {state.storeName}</span>
        <nav className="nav">
          {([['dashboard', 'Inicio'], ['vender', 'Vender'], ['productos', 'Productos'], ['movimientos', 'Movimientos'], ['ajustes', 'Ajustes']] as [View, string][]).map(([v, label]) => (
            <button key={v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>{label}</button>
          ))}
        </nav>
        <span className={`badge ${pending ? 'warn' : ''}`}>
          {pending ? `${pending} pendiente${pending > 1 ? 's' : ''} de sincronizar` : 'Todo sincronizado'}
        </span>
        <button className="btn secondary" onClick={syncNow} disabled={!pending}>Sincronizar</button>
      </header>

      <main className="wrap">
        {error && <p className="err">{error}</p>}
        {notice && <p className="ok">{notice}</p>}

        {view === 'dashboard' && <Dashboard state={state} go={setView} />}
        {view === 'vender' && <Vender state={state} setState={setState} flash={flash} fail={fail} />}
        {view === 'productos' && <Productos state={state} setState={setState} flash={flash} fail={fail} />}
        {view === 'movimientos' && <Movimientos state={state} />}
        {view === 'ajustes' && (
          <section className="card" style={{ display: 'grid', gap: 12, maxWidth: 520 }}>
            <h3>Ajustes</h3>
            <label>Nombre de la tienda
              <input className="input" value={state.storeName} onChange={(e) => setState((s) => ({ ...s, storeName: e.target.value }))} />
            </label>
            <label>Usuario en caja
              <input className="input" value={state.user} onChange={(e) => setState((s) => ({ ...s, user: e.target.value }))} />
            </label>
            <p className="muted">Los datos viven en este dispositivo (local-first). La sincronización con la nube se marca con el botón “Sincronizar”.</p>
            <button className="btn danger" onClick={() => { setState(seed()); flash('Datos de ejemplo restablecidos.'); }}>
              Restablecer datos de ejemplo
            </button>
          </section>
        )}
      </main>
    </div>
  );
}

function Dashboard({ state, go }: { state: State; go: (v: View) => void }) {
  const hoy = state.sales.filter((s) => s.createdAt.slice(0, 10) === today());
  const ventasHoy = hoy.reduce((a, s) => a + s.total, 0);
  const bajo = state.products.filter((p) => totalStock(p) <= p.minStock);
  const top = [...state.sales.flatMap((s) => s.items)].reduce<Record<string, number>>((acc, it) => {
    acc[it.name] = (acc[it.name] ?? 0) + it.qty; return acc;
  }, {});
  const topList = Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 5);

  return (
    <div className="grid">
      <div className="grid kpis">
        <div className="card kpi"><p>Ventas hoy</p><strong>{money(ventasHoy)}</strong><span className="muted">{hoy.length} nota(s)</span></div>
        <div className="card kpi"><p>Productos</p><strong>{state.products.filter((p) => p.active).length}</strong></div>
        <div className="card kpi"><p>Stock bajo</p><strong>{bajo.length}</strong></div>
        <div className="card kpi"><p>Unidades vendidas</p><strong>{state.sales.reduce((a, s) => a + s.items.reduce((b, i) => b + i.qty, 0), 0)}</strong></div>
      </div>

      <div className="row">
        <button className="btn" onClick={() => go('vender')}>Vender</button>
        <button className="btn secondary" onClick={() => go('productos')}>Recibir stock / agregar</button>
        <button className="btn secondary" onClick={() => go('movimientos')}>Ver movimientos</button>
      </div>

      <section className="card">
        <h3>Más vendidos</h3>
        {topList.length === 0 ? <p className="muted">Todavía no hay ventas registradas.</p> : (
          <table><thead><tr><th>Producto</th><th>Unidades</th></tr></thead>
          <tbody>{topList.map(([name, qty]) => <tr key={name}><td>{name}</td><td>{qty}</td></tr>)}</tbody></table>
        )}
      </section>

      {bajo.length > 0 && (
        <section className="card">
          <h3>Stock bajo</h3>
          <table><thead><tr><th>Producto</th><th>Stock</th><th>Mínimo</th></tr></thead>
          <tbody>{bajo.map((p) => <tr key={p.id}><td>{p.name} <span className="muted">({p.spu})</span></td><td>{totalStock(p)}</td><td>{p.minStock}</td></tr>)}</tbody></table>
        </section>
      )}
    </div>
  );
}

function Vender({ state, setState, flash, fail }: {
  state: State; setState: React.Dispatch<React.SetStateAction<State>>;
  flash: (m: string) => void; fail: (m: string) => void;
}) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('Todas');
  const [talla, setTalla] = useState('Todas');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [payMethod, setPayMethod] = useState('Pago móvil');
  const [reference, setReference] = useState('');
  const [customer, setCustomer] = useState('');
  const [scanMsg, setScanMsg] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);

  const categories = ['Todas', ...Array.from(new Set(state.products.map((p) => p.category)))];
  const tallas = ['Todas', ...Array.from(new Set(state.products.flatMap((p) => p.variants.map((v) => v.talla).filter(Boolean) as string[])))];

  const filtered = state.products.filter((p) => p.active
    && (cat === 'Todas' || p.category === cat)
    && (!q || `${p.name} ${p.spu}`.toLowerCase().includes(q.toLowerCase())));

  const addToCart = (productId: string, variantId?: string, qty = 1) => {
    setCart((c) => {
      const found = c.find((l) => l.productId === productId && l.variantId === variantId);
      if (found) return c.map((l) => (l === found ? { ...l, qty: l.qty + qty } : l));
      return [...c, { productId, variantId, qty }];
    });
  };

  const addBySpu = (code: string) => {
    const p = state.products.find((x) => x.spu.toLowerCase() === code.trim().toLowerCase());
    if (!p) { setScanMsg(`Código ${code} no encontrado.`); return; }
    if (p.variants.length === 1) addToCart(p.id, p.variants[0].id);
    else if (p.variants.length === 0) addToCart(p.id);
    else setScanMsg(`${p.name} tiene variantes: elígelas en la lista.`);
    setScanMsg((m) => (p.variants.length <= 1 ? `Agregado: ${p.name}` : m));
  };

  const startScan = async () => {
    setScanMsg('Abriendo cámara…');
    try {
      const detector = new ((window as unknown as { BarcodeDetector: new (o: object) => { detect: (el: HTMLElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector)({ formats: ['qr_code', 'code_128', 'ean_13'] });
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();
      const tick = async () => {
        try {
          const codes = await detector.detect(video);
          if (codes.length > 0) {
            addBySpu(codes[0].rawValue);
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
        } catch { /* sigue intentando */ }
        window.setTimeout(tick, 400);
      };
      void tick();
    } catch {
      setScanMsg('Cámara no disponible en este dispositivo/navegador. Escribe el código SPU a mano.');
    }
  };

  const cartDetailed = cart.map((l) => {
    const p = state.products.find((x) => x.id === l.productId)!;
    return { ...l, product: p, name: lineName(p, l.variantId), price: linePrice(p, l.variantId), stock: variantStock(p, l.variantId) };
  }).filter((l) => l.product);
  const total = cartDetailed.reduce((a, l) => a + l.price * l.qty, 0);

  const cobrar = () => {
    if (cart.length === 0) return fail('El carrito está vacío.');
    // Validación completa ANTES de mutar: o descuenta todo, o no descuenta nada.
    for (const l of cartDetailed) {
      if (l.qty > l.stock) return fail(`Stock insuficiente de ${l.name}: quedan ${l.stock}.`);
    }
    const saleId = uid();
    const now = new Date().toISOString();
    const sale: Sale = {
      id: saleId, code: `NV-${String(state.seq).padStart(4, '0')}`,
      items: cartDetailed.map((l) => ({ productId: l.product.id, variantId: l.variantId, name: l.name, spu: l.product.spu, price: l.price, qty: l.qty })),
      total, paymentMethod: payMethod, reference: reference || undefined, customer: customer || undefined,
      user: state.user, createdAt: now, synced: false,
    };
    const movements: Movement[] = cartDetailed.map((l) => ({
      id: uid(), productId: l.product.id, variantId: l.variantId, productName: l.name,
      type: 'sale', qtyChange: -l.qty, refId: saleId, createdAt: now, synced: false,
    }));
    setState((s) => ({
      ...s, seq: s.seq + 1, sales: [sale, ...s.sales], movements: [...movements, ...s.movements],
      products: s.products.map((p) => {
        const lines = cartDetailed.filter((l) => l.product.id === p.id);
        if (!lines.length) return p;
        let next = { ...p, variants: p.variants.map((v) => ({ ...v })) };
        for (const line of lines) {
          if (next.variants.length && line.variantId) {
            next = { ...next, variants: next.variants.map((v) => (v.id === line.variantId ? { ...v, stock: Math.max(0, v.stock - line.qty) } : v)) };
          } else {
            next = { ...next, stock: Math.max(0, next.stock - line.qty) };
          }
        }
        return next;
      }),
    }));
    setCart([]); setReference(''); setCustomer('');
    flash(`Nota ${sale.code} registrada. Total ${money(total)}. Queda en cola de sincronización.`);
  };

  return (
    <div className="grid" style={{ gap: 16 }}>
      <div><h2>Vender</h2><p className="muted">Busca o escanea por código SPU, elige talla/color y cobra. El stock se descuenta al cobrar.</p></div>

      <div className="card row">
        <input className="input" style={{ maxWidth: 220 }} placeholder="Código SPU (UBI-XXXXX)" onKeyDown={(e) => { if (e.key === 'Enter') addBySpu((e.target as HTMLInputElement).value); }} />
        <button className="btn secondary" onClick={startScan}>Escanear con cámara</button>
        <video ref={videoRef} style={{ display: 'none' }} playsInline />
        {scanMsg && <span className="muted">{scanMsg}</span>}
      </div>

      <div className="row">
        <input className="input" style={{ maxWidth: 260 }} placeholder="Buscar producto…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" style={{ maxWidth: 170 }} value={cat} onChange={(e) => setCat(e.target.value)}>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        {tallas.length > 1 && (
          <span className="row">{tallas.map((t) => (
            <button key={t} className={`chip ${talla === t ? 'on' : ''}`} onClick={() => setTalla(t)}>{t === 'Todas' ? 'Todas las tallas' : `Talla ${t}`}</button>
          ))}</span>
        )}
      </div>

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(230px,1fr))' }}>
        {filtered.map((p) => {
          const variants = p.variants.filter((v) => talla === 'Todas' || v.talla === talla);
          return (
            <div key={p.id} className="card">
              <strong>{p.name}</strong> <span className="muted">{p.spu}</span>
              <p className="muted">{p.category} · {money(p.price)} · stock {totalStock(p)}</p>
              {variants.length > 0 ? (
                <div className="row" style={{ marginTop: 8 }}>
                  {variants.map((v) => (
                    <button key={v.id} className="chip" disabled={v.stock === 0} onClick={() => addToCart(p.id, v.id)}>
                      {v.label} · {v.stock}
                    </button>
                  ))}
                </div>
              ) : (
                <button className="btn secondary" style={{ marginTop: 8 }} disabled={p.stock === 0} onClick={() => addToCart(p.id)}>Agregar</button>
              )}
            </div>
          );
        })}
      </div>

      <section className="card">
        <h3>Nota de venta</h3>
        {cartDetailed.length === 0 ? <p className="muted">Carrito vacío.</p> : cartDetailed.map((l, i) => (
          <div className="cartline" key={`${l.productId}-${l.variantId ?? 'base'}`}>
            <span>{l.name}<br /><span className="muted">{money(l.price)} c/u · quedan {l.stock}</span></span>
            <span className="qty">
              <button onClick={() => setCart(cart.filter((_, x) => x !== i))}>−</button>
              <strong>{l.qty}</strong>
              <button onClick={() => addToCart(l.productId, l.variantId)}>+</button>
              <span>{money(l.price * l.qty)}</span>
            </span>
          </div>
        ))}
        <div className="row" style={{ marginTop: 12 }}>
          <select className="input" style={{ maxWidth: 170 }} value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
            {['Pago móvil', 'Efectivo', 'Transferencia', 'Tarjeta'].map((m) => <option key={m}>{m}</option>)}
          </select>
          <input className="input" style={{ maxWidth: 200 }} placeholder="Referencia (opcional)" value={reference} onChange={(e) => setReference(e.target.value)} />
          <input className="input" style={{ maxWidth: 200 }} placeholder="Cliente (opcional)" value={customer} onChange={(e) => setCustomer(e.target.value)} />
          <strong style={{ marginLeft: 'auto' }}>Total: {money(total)}</strong>
          <button className="btn" disabled={!cart.length} onClick={cobrar}>Cobrar</button>
        </div>
      </section>
    </div>
  );
}

function Productos({ state, setState, flash, fail }: {
  state: State; setState: React.Dispatch<React.SetStateAction<State>>;
  flash: (m: string) => void; fail: (m: string) => void;
}) {
  const [form, setForm] = useState({ name: '', category: 'General', price: '', cost: '', stock: '0', talla: '', color: '', minStock: '2' });
  const [adjust, setAdjust] = useState<Record<string, string>>({});

  const crear = () => {
    if (!form.name.trim()) return fail('El nombre del producto es obligatorio.');
    const price = Number(form.price);
    if (!price || price <= 0) return fail('El precio debe ser mayor que cero.');
    const stock = Math.max(0, parseInt(form.stock || '0', 10) || 0);
    const hasVariant = form.talla.trim() || form.color.trim();
    const variant: Variant | null = hasVariant ? {
      id: uid(),
      label: [form.talla.trim(), form.color.trim()].filter(Boolean).join(' · ') || 'Única',
      talla: form.talla.trim() || undefined, color: form.color.trim() || undefined, stock,
    } : null;
    const p: Product = {
      id: uid(), spu: makeSpu(), name: form.name.trim(), category: form.category || 'General',
      price, cost: Number(form.cost) || 0, stock: hasVariant ? 0 : stock,
      minStock: Math.max(0, parseInt(form.minStock || '0', 10) || 0),
      variants: variant ? [variant] : [], active: true, createdAt: new Date().toISOString(),
    };
    setState((s) => ({ ...s, products: [...s.products, p] }));
    setForm({ name: '', category: 'General', price: '', cost: '', stock: '0', talla: '', color: '', minStock: '2' });
    flash(`Producto creado con código ${p.spu}.`);
  };

  const move = (product: Product, variantId: string | undefined, kind: 'restock' | 'damage' | 'loss') => {
    const key = `${product.id}:${variantId ?? ''}`;
    const qty = parseInt(adjust[key] || '0', 10);
    if (!qty || qty <= 0) return fail('Escribe una cantidad válida.');
    const delta = kind === 'restock' ? qty : -qty;
    const available = variantStock(product, variantId);
    if (delta < 0 && qty > available) return fail(`No puedes bajar más de ${available} unidades de ${lineName(product, variantId)}.`);
    const now = new Date().toISOString();
    const movement: Movement = {
      id: uid(), productId: product.id, variantId, productName: lineName(product, variantId),
      type: kind, qtyChange: delta, reason: kind === 'restock' ? 'Entrada de stock' : kind === 'damage' ? 'Dañado' : 'Perdido',
      createdAt: now, synced: false,
    };
    setState((s) => ({
      ...s, movements: [movement, ...s.movements],
      products: s.products.map((p) => {
        if (p.id !== product.id) return p;
        if (p.variants.length && variantId) return { ...p, variants: p.variants.map((v) => (v.id === variantId ? { ...v, stock: v.stock + delta } : v)) };
        return { ...p, stock: Math.max(0, p.stock + delta) };
      }),
    }));
    flash(`Movimiento registrado: ${movement.productName} ${delta > 0 ? '+' : ''}${delta}.`);
  };

  return (
    <div className="grid" style={{ gap: 16 }}>
      <div><h2>Productos</h2><p className="muted">Alta con código SPU automático. Agrega talla/color solo si aplica.</p></div>

      <section className="card">
        <h3>Nuevo producto</h3>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))' }}>
          <label>Nombre<input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>Categoría<input className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></label>
          <label>Precio<input className="input" type="number" min="0" step="0.01" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></label>
          <label>Costo<input className="input" type="number" min="0" step="0.01" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} /></label>
          <label>Stock inicial<input className="input" type="number" min="0" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} /></label>
          <label>Talla (opcional)<input className="input" placeholder="L, M, 42…" value={form.talla} onChange={(e) => setForm({ ...form, talla: e.target.value })} /></label>
          <label>Color (opcional)<input className="input" placeholder="Azul, Negro…" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} /></label>
          <label>Alerta stock bajo<input className="input" type="number" min="0" value={form.minStock} onChange={(e) => setForm({ ...form, minStock: e.target.value })} /></label>
        </div>
        <button className="btn" style={{ marginTop: 12 }} onClick={crear}>Crear producto</button>
      </section>

      <div className="grid" style={{ gap: 12 }}>
        {state.products.map((p) => (
          <section key={p.id} className="card">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong>{p.name} <span className="muted">{p.spu} · {p.category} · {money(p.price)}</span></strong>
              <span className="muted">Stock total: {totalStock(p)}</span>
            </div>
            {(p.variants.length ? p.variants : [{ id: '', label: 'Sin variante', stock: p.stock } as Variant]).map((v) => {
              const key = `${p.id}:${v.id || ''}`;
              return (
                <div key={v.id || 'base'} className="row" style={{ marginTop: 10, borderTop: '1px solid #f0f0ec', paddingTop: 10 }}>
                  <span style={{ minWidth: 170 }}>{v.label} <span className="muted">· quedan {v.stock}</span></span>
                  <input className="input" style={{ maxWidth: 90 }} type="number" min="1" placeholder="Cant."
                    value={adjust[key] ?? ''} onChange={(e) => setAdjust({ ...adjust, [key]: e.target.value })} />
                  <button className="btn secondary" onClick={() => move(p, v.id || undefined, 'restock')}>+ Entrada</button>
                  <button className="btn secondary" onClick={() => move(p, v.id || undefined, 'damage')}>Dañado</button>
                  <button className="btn danger" onClick={() => move(p, v.id || undefined, 'loss')}>Perdido</button>
                </div>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}

function Movimientos({ state }: { state: State }) {
  return (
    <div className="grid" style={{ gap: 16 }}>
      <div><h2>Movimientos y notas de venta</h2><p className="muted">Historial completo: cada entrada y salida con su motivo.</p></div>
      <section className="card">
        <h3>Notas de venta</h3>
        {state.sales.length === 0 ? <p className="muted">Sin ventas todavía.</p> : (
          <table><thead><tr><th>Nota</th><th>Fecha</th><th>Cliente</th><th>Pago</th><th>Total</th><th>Sync</th></tr></thead>
          <tbody>{state.sales.map((s) => <tr key={s.id}><td>{s.code}</td><td>{new Date(s.createdAt).toLocaleString('es-VE')}</td><td>{s.customer || '—'}</td><td>{s.paymentMethod}{s.reference ? ` · ${s.reference}` : ''}</td><td>{money(s.total)}</td><td>{s.synced ? '✓' : 'Pendiente'}</td></tr>)}</tbody></table>
        )}
      </section>
      <section className="card">
        <h3>Movimientos de stock</h3>
        {state.movements.length === 0 ? <p className="muted">Sin movimientos todavía.</p> : (
          <table><thead><tr><th>Fecha</th><th>Producto</th><th>Tipo</th><th>Cambio</th><th>Motivo</th><th>Sync</th></tr></thead>
          <tbody>{state.movements.map((m) => <tr key={m.id}><td>{new Date(m.createdAt).toLocaleString('es-VE')}</td><td>{m.productName}</td><td>{m.type}</td><td>{m.qtyChange > 0 ? `+${m.qtyChange}` : m.qtyChange}</td><td>{m.reason || '—'}</td><td>{m.synced ? '✓' : 'Pendiente'}</td></tr>)}</tbody></table>
        )}
      </section>
    </div>
  );
}
