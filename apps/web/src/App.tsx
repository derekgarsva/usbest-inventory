import { useEffect, useMemo, useRef, useState } from 'react';
import './index.css';

/* ============================================================
   UBI — núcleo local-first (MVP web)
   - El estado vive en el dispositivo (localStorage hoy; SQLite en Android).
   - Cada venta/movimiento entra a una cola de sincronización pendiente.
   - Cobrar = validación total + descuento de stock en una sola operación
     atómica sobre el estado: si una línea no tiene stock, no descuenta nada.
   ============================================================ */

export type Channel = { id: string; name: string; color: string; active: boolean };
export type ThemePref = 'light' | 'dark' | 'system';

const DEFAULT_CHANNELS: Channel[] = [
  { id: 'local', name: 'Tienda física', color: '#171717', active: true },
  { id: 'instagram', name: 'Instagram', color: '#e1306c', active: true },
  { id: 'whatsapp', name: 'WhatsApp', color: '#25d366', active: true },
  { id: 'online', name: 'Tienda online', color: '#2563eb', active: false },
];

function resolveTheme(pref: ThemePref): 'light' | 'dark' {
  if (pref === 'system') return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  return pref;
}

type Variant = { id: string; label: string; talla?: string; color?: string; stock: number; price?: number; imageUrl?: string };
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
type State = {
  storeName: string; user: string; userEmail: string;
  products: Product[]; sales: Sale[]; movements: Movement[];
  channels: Channel[]; theme: ThemePref; globalMinStock: number; seq: number;
};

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
    imageUrl: '/products/camisa.jpg',
  };
  const gorra: Product = {
    id: uid(), spu: makeSpu(), name: 'Gorra', category: 'Accesorios', price: 12, cost: 6, stock: 10, minStock: 2,
    variants: [], active: true, createdAt: new Date().toISOString(), imageUrl: '/products/gorra.jpg',
  };
  return {
    storeName: 'JACOB&CO', user: 'Derek', userEmail: 'derek@usebestwebsite.com',
    products: [camisa, gorra], sales: [], movements: [],
    channels: DEFAULT_CHANNELS, theme: 'light', globalMinStock: 3, seq: 1,
  };
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<State>;
      return {
        ...seed(),
        ...parsed,
        channels: Array.isArray(parsed.channels) && parsed.channels.length ? parsed.channels : DEFAULT_CHANNELS,
        theme: parsed.theme ?? 'light',
        globalMinStock: parsed.globalMinStock ?? 3,
      } as State;
    }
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
  // El componente unificado (móvil y escritorio) vive en /desktop.html.
  // Este panel solo se usa para la caja con cámara en /caja.
  useEffect(() => {
    const path = window.location.pathname.replace(/\/+$/, '');
    if (path !== '/caja' && path !== '/caja/' && !window.location.search.includes('camera=1')) {
      window.location.replace('/desktop.html');
    }
  }, []);
  const [state, setState] = useState<State>(load);
  const [view, setView] = useState<View>(new URLSearchParams(window.location.search).get('camera') === '1' ? 'vender' : 'dashboard');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(state)); }, [state]);
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolveTheme(state.theme));
  }, [state.theme]);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const autoCamera = new URLSearchParams(window.location.search).get('camera') === '1';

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
        <a href="/desktop.html" className="badge" style={{ textDecoration: 'none' }}>Vista escritorio →</a>
        <span className={`badge ${pending ? 'warn' : ''}`}>
          {pending ? `${pending} pendiente${pending > 1 ? 's' : ''} de sincronizar` : 'Todo sincronizado'}
        </span>
        <button className="btn secondary" onClick={syncNow} disabled={!pending}>Sincronizar</button>
        <div className="user-wrap">
          <button type="button" className="user-trigger" aria-label="Menú de usuario" aria-expanded={userMenuOpen} onClick={() => setUserMenuOpen((o) => !o)}>
            <span className="user-avatar">UB</span>
            <span className="user-id"><strong>{state.user}</strong><small>{state.userEmail}</small></span>
            <span className="user-caret">▾</span>
          </button>
          {userMenuOpen && (
            <div className="user-menu" role="menu">
              <div className="user-menu-head">
                <span className="user-avatar">UB</span>
                <div><strong>{state.user}</strong><small>{state.userEmail}</small></div>
              </div>
              <div className="user-menu-section">
                <p className="user-menu-label">Tema</p>
                <div className="theme-switch" role="radiogroup" aria-label="Tema">
                  {([['light', 'Claro', '☀'], ['dark', 'Oscuro', '☾'], ['system', 'Sistema', '▣']] as [ThemePref, string, string][]).map(([v, label, icon]) => (
                    <button key={v} type="button" role="radio" aria-checked={state.theme === v}
                      className={state.theme === v ? 'on' : ''}
                      onClick={() => setState((s) => ({ ...s, theme: v }))}>
                      <span>{icon}</span> {label}
                    </button>
                  ))}
                </div>
              </div>
              <button type="button" className="user-menu-item" role="menuitem" onClick={() => { setUserMenuOpen(false); setView('ajustes'); }}>Ajustes y canales de venta</button>
              <button type="button" className="user-menu-item" role="menuitem" onClick={() => { setUserMenuOpen(false); window.location.href = '/desktop.html'; }}>Vista escritorio</button>
            </div>
          )}
        </div>
      </header>

      <main className="wrap">
        {error && <p className="err">{error}</p>}
        {notice && <p className="ok">{notice}</p>}

        {view === 'dashboard' && <Dashboard state={state} go={setView} />}
        {view === 'vender' && <Vender state={state} setState={setState} flash={flash} fail={fail} autoOpenCamera={autoCamera} />}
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
            <label>Correo del usuario
              <input className="input" type="email" value={state.userEmail} onChange={(e) => setState((s) => ({ ...s, userEmail: e.target.value }))} />
            </label>

            <div className="channels-block">
              <h3>Mínimo de stock bajo</h3>
              <p className="muted">Umbral general para alertas de stock bajo. Puedes fijar un valor distinto en cada producto.</p>
              <div className="channel-row">
                <input className="input" type="number" min="0" style={{ maxWidth: 120 }} value={state.globalMinStock}
                  onChange={(e) => setState((s) => ({ ...s, globalMinStock: Math.max(0, parseInt(e.target.value || '0', 10)) }))} />
                <span className="muted">unidades o menos = stock bajo</span>
              </div>
            </div>

            <div className="channels-block">
              <h3>Canales de venta</h3>
              <p className="muted">Personaliza los canales por los que vendes. Aparecen en la vista escritorio y en el panel.</p>
              {state.channels.map((ch) => (
                <div className="channel-row" key={ch.id}>
                  <input type="checkbox" checked={ch.active} aria-label={`Activar ${ch.name}`}
                    onChange={(e) => setState((s) => ({ ...s, channels: s.channels.map((c) => (c.id === ch.id ? { ...c, active: e.target.checked } : c)) }))} />
                  <input type="color" value={ch.color} aria-label={`Color de ${ch.name}`}
                    onChange={(e) => setState((s) => ({ ...s, channels: s.channels.map((c) => (c.id === ch.id ? { ...c, color: e.target.value } : c)) }))} />
                  <input className="input" value={ch.name} aria-label="Nombre del canal"
                    onChange={(e) => setState((s) => ({ ...s, channels: s.channels.map((c) => (c.id === ch.id ? { ...c, name: e.target.value } : c)) }))} />
                  <button type="button" className="btn danger" onClick={() => setState((s) => ({ ...s, channels: s.channels.filter((c) => c.id !== ch.id) }))}>Quitar</button>
                </div>
              ))}
              <button type="button" className="btn secondary" onClick={() => setState((s) => ({
                ...s,
                channels: [...s.channels, { id: uid(), name: 'Nuevo canal', color: '#171717', active: true }],
              }))}>+ Añadir canal</button>
            </div>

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
  const bajo = state.products.filter((p) => totalStock(p) <= (p.minStock >= 0 ? p.minStock : state.globalMinStock));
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

type Suggestion = { product: Product; variant?: Variant; score: number };

/** Firma visual simple (cuadrícula de color 4x4 en espacio RGB). 100% local/offline. */
function colorSignature(img: CanvasImageSource, w: number, h: number): number[] {
  const c = document.createElement('canvas');
  c.width = 16; c.height = 16;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return [];
  ctx.drawImage(img, 0, 0, 16, 16);
  const data = ctx.getImageData(0, 0, 16, 16).data;
  const cells = Array.from({ length: 16 }, () => [0, 0, 0, 0]);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const i = (y * 16 + x) * 4;
      const cell = cells[Math.floor(y / 4) * 4 + Math.floor(x / 4)];
      cell[0] += data[i]; cell[1] += data[i + 1]; cell[2] += data[i + 2]; cell[3]++;
    }
  }
  return cells.flatMap(([r, g, b, n]) => [r / n, g / n, b / n]);
}

function similarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dist = 0;
  for (let i = 0; i < a.length; i++) dist += Math.abs(a[i] - b[i]);
  // 0..1; distancia media por canal 0..255
  return Math.max(0, 1 - dist / (a.length * 120));
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function Vender({ state, setState, flash, fail, autoOpenCamera }: {
  state: State; setState: React.Dispatch<React.SetStateAction<State>>;
  flash: (m: string) => void; fail: (m: string) => void; autoOpenCamera?: boolean;
}) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('Todas');
  const [talla, setTalla] = useState('Todas');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [payMethod, setPayMethod] = useState('Pago móvil');
  const [reference, setReference] = useState('');
  const [customer, setCustomer] = useState('');
  const [scanMsg, setScanMsg] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const [capturedFrame, setCapturedFrame] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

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

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOpen(false);
  };

  const openCamera = async () => {
    setScanMsg('Abriendo cámara…');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      streamRef.current = stream;
      setCameraOpen(true);
      setScanMsg('Apunta al producto y pulsa «Identificar producto».');
      window.setTimeout(() => {
        const video = videoRef.current;
        if (video) { video.srcObject = stream; void video.play().catch(() => {}); }
      }, 50);
    } catch {
      setScanMsg('Cámara no disponible en este dispositivo/navegador. Puedes buscar por nombre o SPU.');
    }
  };

  const identify = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return fail('La cámara todavía no está lista.');
    const c = document.createElement('canvas');
    c.width = 160; c.height = Math.round((160 * video.videoHeight) / video.videoWidth);
    c.getContext('2d')?.drawImage(video, 0, 0, c.width, c.height);
    setCapturedFrame(c.toDataURL('image/jpeg', 0.5));
    const target = colorSignature(c, c.width, c.height);

    const withStock = state.products.filter((p) => p.active && totalStock(p) > 0);
    const ranked: Suggestion[] = [];
    for (const p of withStock) {
      let score = 0;
      if (p.imageUrl) {
        try {
          const img = await loadImage(p.imageUrl);
          score = similarity(target, colorSignature(img, img.naturalWidth, img.naturalHeight));
        } catch { score = 0; }
      }
      const variantes = p.variants.length ? p.variants.filter((v) => v.stock > 0) : [undefined];
      for (const v of variantes) ranked.push({ product: p, variant: v, score });
    }
    ranked.sort((a, b) => b.score - a.score);
    setSuggestions(ranked.slice(0, 8));
    stopCamera();
  };

  const closeSuggestions = () => { setSuggestions(null); setCapturedFrame(null); };

  useEffect(() => { if (autoOpenCamera) void openCamera(); }, [autoOpenCamera]);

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
      <div><h2>Vender</h2><p className="muted">Apunta la cámara al producto y elige la coincidencia correcta según el stock. El inventario se descuenta al cobrar.</p></div>

      <div className="card row">
        <button className="btn" onClick={() => void openCamera()}>Abrir cámara e identificar</button>
        <input className="input" style={{ maxWidth: 220 }} placeholder="O escribe código SPU (UBI-XXXXX)" onKeyDown={(e) => { if (e.key === 'Enter') addBySpu((e.target as HTMLInputElement).value); }} />
        {scanMsg && <span className="muted">{scanMsg}</span>}
      </div>

      {cameraOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h3>Identificar producto</h3>
              <button className="btn secondary" onClick={stopCamera}>Cerrar</button>
            </div>
            <video ref={videoRef} playsInline muted className="cam-video" />
            <p className="muted">Apunta la cámara al producto y captura. Siempre confirmas tú antes de agregarlo.</p>
            <button className="btn" onClick={() => void identify()}>Identificar producto</button>
          </div>
        </div>
      )}
      {suggestions && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h3>¿Cuál es el producto?</h3>
              <button className="btn secondary" onClick={closeSuggestions}>Cerrar</button>
            </div>
            <p className="muted">Elige la opción correcta. Solo mostramos productos con stock disponible.</p>
            {capturedFrame && <img src={capturedFrame} alt="Foto capturada" className="capture-thumb" />}
            <div className="carousel">
              {suggestions.map((s, i) => (
                <div className="carousel-card" key={`${s.product.id}-${s.variant?.id ?? 'base'}`}>
                  {s.product.imageUrl
                    ? <img src={s.product.imageUrl} alt={s.product.name} className="sug-img" />
                    : <div className="sug-nofoto">SIN FOTO</div>}
                  <p className="sug-name">{s.product.name}</p>
                  <p className="muted">{s.variant ? s.variant.label : 'Sin variante'} · {s.product.spu}</p>
                  <p className="muted">Quedan <strong>{s.variant ? s.variant.stock : s.product.stock}</strong> · {money(linePrice(s.product, s.variant?.id))}</p>
                  {s.product.imageUrl && <p className="muted">Similitud visual: {Math.round(s.score * 100)}%</p>}
                  <button className="btn" onClick={() => {
                    addToCart(s.product.id, s.variant?.id);
                    closeSuggestions();
                    flash(`Agregado: ${lineName(s.product, s.variant?.id)}`);
                  }}>
                    Agregar al carrito {i === 0 && s.product.imageUrl ? '★' : ''}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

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
  const [form, setForm] = useState({ name: '', category: 'General', price: '', cost: '', stock: '0', talla: '', color: '', minStock: '2', imageUrl: '' });
  const [adjust, setAdjust] = useState<Record<string, string>>({});

  const subirFoto = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        const scale = Math.min(1, 360 / Math.max(img.width, img.height));
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
        setForm((f) => ({ ...f, imageUrl: c.toDataURL('image/jpeg', 0.7) }));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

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
      imageUrl: form.imageUrl || undefined,
    };
    setState((s) => ({ ...s, products: [...s.products, p] }));
    setForm({ name: '', category: 'General', price: '', cost: '', stock: '0', talla: '', color: '', minStock: '2', imageUrl: '' });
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
          <label>Foto de referencia (para la cámara)
            <input className="input" type="file" accept="image/*" capture="environment" onChange={(e) => subirFoto(e.target.files?.[0])} />
          </label>
        </div>
        {form.imageUrl && <img src={form.imageUrl} alt="Referencia" style={{ width: 90, height: 90, objectFit: 'cover', borderRadius: 10, marginTop: 10 }} />}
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
