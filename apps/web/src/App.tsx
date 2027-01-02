import { useEffect, useMemo, useRef, useState } from 'react';
import './index.css';

/* ============================================================
   UBI · CAJA (primeros principios)

   Axiomas:
   1. La caja existe para descontar stock correctamente.
   2. La cámara solo produce una imagen; no identifica nada.
   3. Ningún descuento ocurre sin confirmación humana.
   4. Toda salida es atómica: todas las líneas o ninguna.
   5. Sin cámara/foto/señal, la caja sigue funcionando.

   Contrato de datos: ubi_state_v1 (compartido con /desktop.html).
   ============================================================ */

export type Channel = { id: string; name: string; color: string; active: boolean };
export type ThemePref = 'light' | 'dark' | 'system';

const DEFAULT_CHANNELS: Channel[] = [
  { id: 'local', name: 'Tienda física', color: '#171717', active: true },
  { id: 'instagram', name: 'Instagram', color: '#e1306c', active: true },
  { id: 'whatsapp', name: 'WhatsApp', color: '#25d366', active: true },
  { id: 'online', name: 'Tienda online', color: '#2563eb', active: false },
];

type Variant = { id: string; label: string; talla?: string; color?: string; stock: number; price?: number; imageUrl?: string };
type Product = {
  id: string; spu: string; name: string; category: string;
  price: number; cost: number; stock: number; minStock: number;
  variants: Variant[]; active: boolean; createdAt: string; imageUrl?: string;
};
type SaleLine = { productId: string; variantId?: string; name: string; spu: string; price: number; qty: number };
type Sale = {
  id: string; code: string; lines: SaleLine[]; total: number;
  payment?: string; reference?: string; customer?: string;
  user: string; createdAt: string; synced: boolean;
};
type Movement = {
  id: string; productId: string; variantId?: string; productName: string;
  type: 'sale' | 'restock' | 'damage' | 'loss' | 'adjustment';
  qtyChange: number; reason?: string; refId?: string; createdAt: string; synced: boolean;
};
type State = {
  storeName: string; user: string; userEmail: string;
  products: Product[]; sales: Sale[]; movements: Movement[];
  channels: Channel[]; theme: ThemePref; globalMinStock: number; seq: number;
};

const KEY = 'ubi_state_v1';
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const money = (n: number) => `$${n.toFixed(2)}`;
const nowIso = () => new Date().toISOString();
const resolveTheme = (p: ThemePref) =>
  p === 'system' ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : p;

function makeSpu(): string {
  const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return 'UBI-' + Array.from({ length: 5 }, () => a[Math.floor(Math.random() * a.length)]).join('');
}

function seed(): State {
  const camisa: Product = {
    id: uid(), spu: makeSpu(), name: 'Camisa', category: 'Ropa', price: 18, cost: 10, stock: 0, minStock: 3, active: true,
    createdAt: nowIso(), imageUrl: '/products/camisa.jpg',
    variants: [
      { id: uid(), label: 'L · Azul', talla: 'L', color: 'Azul', stock: 5 },
      { id: uid(), label: 'L · Negro', talla: 'L', color: 'Negro', stock: 3 },
      { id: uid(), label: 'M · Azul', talla: 'M', color: 'Azul', stock: 4 },
      { id: uid(), label: 'M · Negro', talla: 'M', color: 'Negro', stock: 0 },
    ],
  };
  const gorra: Product = {
    id: uid(), spu: makeSpu(), name: 'Gorra', category: 'Accesorios', price: 12, cost: 6, stock: 10, minStock: 2,
    variants: [], active: true, createdAt: nowIso(), imageUrl: '/products/gorra.jpg',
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
      const p = JSON.parse(raw) as Partial<State>;
      return {
        ...seed(), ...p,
        channels: Array.isArray(p.channels) && p.channels.length ? p.channels : DEFAULT_CHANNELS,
        theme: p.theme ?? 'light',
        globalMinStock: p.globalMinStock ?? 3,
      } as State;
    }
  } catch { /* semilla limpia */ }
  return seed();
}

const variantStock = (p: Product, variantId?: string) =>
  variantId ? (p.variants.find((v) => v.id === variantId)?.stock ?? 0) : p.stock;
const lineLabel = (p: Product, variantId?: string) => {
  const v = p.variants.find((x) => x.id === variantId);
  return v ? `${p.name} · ${v.label}` : p.name;
};
const linePrice = (p: Product, variantId?: string) => p.variants.find((x) => x.id === variantId)?.price ?? p.price;
const linePhoto = (p: Product, variantId?: string) => p.variants.find((x) => x.id === variantId)?.imageUrl ?? p.imageUrl;

type Candidate = { product: Product; variantId?: string; label: string; stock: number; price: number; photo?: string };
function candidates(state: State): Candidate[] {
  const out: Candidate[] = [];
  for (const p of state.products) {
    if (!p.active) continue;
    if (p.variants.length) {
      for (const v of p.variants) {
        if (v.stock > 0) out.push({
          product: p, variantId: v.id, label: `${p.name} · ${v.label}`,
          stock: v.stock, price: v.price ?? p.price, photo: v.imageUrl ?? p.imageUrl,
        });
      }
    } else if (p.stock > 0) {
      out.push({ product: p, label: p.name, stock: p.stock, price: p.price, photo: p.imageUrl });
    }
  }
  return out;
}

type DraftLine = { productId: string; variantId?: string; qty: number };

export default function Caja() {
  const [state, setState] = useState<State>(load);
  const [draft, setDraft] = useState<DraftLine[]>([]);
  const [query, setQuery] = useState('');
  const [frame, setFrame] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [payment, setPayment] = useState('');
  const [reference, setReference] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // El componente unificado vive en /desktop.html; este archivo es solo /caja.
  useEffect(() => {
    const path = window.location.pathname.replace(/\/+$/, '');
    if (path !== '/caja' && !window.location.search.includes('camera=1')) {
      window.location.replace('/desktop.html');
    }
  }, []);

  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(state)); }, [state]);
  useEffect(() => { document.documentElement.setAttribute('data-theme', resolveTheme(state.theme)); }, [state.theme]);

  const autoCamera = new URLSearchParams(window.location.search).get('camera') === '1';
  const list = useMemo(() => candidates(state), [state.products]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? list.filter((c) => `${c.label} ${c.product.spu} ${c.product.category}`.toLowerCase().includes(q)) : list;
  }, [list, query]);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraOpen(false);
  };
  const openCamera = async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      streamRef.current = stream;
      setCameraOpen(true);
      window.setTimeout(() => {
        const v = videoRef.current;
        if (v) { v.srcObject = stream; void v.play().catch(() => {}); }
      }, 50);
    } catch {
      setError('Cámara no disponible (requiere HTTPS o localhost). Puedes buscar por nombre o SPU.');
    }
  };
  useEffect(() => { if (autoCamera) void openCamera(); }, [autoCamera]);
  useEffect(() => () => { streamRef.current?.getTracks().forEach((t) => t.stop()); }, []);

  /** Axioma 2: capturar SOLO produce una imagen. No decide nada. */
  const capture = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return setError('La cámara todavía no está lista.');
    const c = document.createElement('canvas');
    c.width = 240; c.height = Math.round((240 * v.videoHeight) / v.videoWidth);
    c.getContext('2d')?.drawImage(v, 0, 0, c.width, c.height);
    setFrame(c.toDataURL('image/jpeg', 0.6));
    stopCamera();
    setQuery(''); // Axioma 3: el humano elige de la lista completa con stock.
  };

  const addLine = (productId: string, variantId?: string) => {
    setDraft((d) => {
      const existing = d.find((x) => x.productId === productId && x.variantId === variantId);
      if (existing) return d.map((x) => (x === existing ? { ...x, qty: x.qty + 1 } : x));
      return [...d, { productId, variantId, qty: 1 }];
    });
    setError('');
  };
  const setQty = (productId: string, variantId: string | undefined, qty: number) => {
    setDraft((d) => d.map((x) => (x.productId === productId && x.variantId === variantId ? { ...x, qty } : x)).filter((x) => x.qty > 0));
  };

  const detailed = draft.map((l) => {
    const p = state.products.find((x) => x.id === l.productId);
    if (!p) return null;
    return { ...l, product: p, label: lineLabel(p, l.variantId), price: linePrice(p, l.variantId), stock: variantStock(p, l.variantId), photo: linePhoto(p, l.variantId) };
  }).filter((x): x is NonNullable<typeof x> => Boolean(x));
  const total = detailed.reduce((a, l) => a + l.price * l.qty, 0);
  const totalUnits = detailed.reduce((a, l) => a + l.qty, 0);

  /** Axioma 4: validar todo antes de mutar; una sola operación sobre el estado. */
  const registrar = () => {
    if (!detailed.length) return setError('Selecciona al menos un producto.');
    for (const l of detailed) {
      if (l.qty > l.stock) return setError(`Stock insuficiente de ${l.label}: quedan ${l.stock}.`);
    }
    const id = uid();
    const at = nowIso();
    const sale: Sale = {
      id, code: `NV-${String(state.seq).padStart(4, '0')}`,
      lines: detailed.map((l) => ({ productId: l.product.id, variantId: l.variantId, name: l.label, spu: l.product.spu, price: l.price, qty: l.qty })),
      total, payment: payment || undefined, reference: reference || undefined,
      user: state.user, createdAt: at, synced: false,
    };
    const movements: Movement[] = detailed.map((l) => ({
      id: uid(), productId: l.product.id, variantId: l.variantId, productName: l.label,
      type: 'sale', qtyChange: -l.qty, refId: id, createdAt: at, synced: false,
    }));
    setState((s) => ({
      ...s, seq: s.seq + 1, sales: [sale, ...s.sales], movements: [...movements, ...s.movements],
      products: s.products.map((p) => {
        const lines = detailed.filter((l) => l.product.id === p.id);
        if (!lines.length) return p;
        let next: Product = { ...p, variants: p.variants.map((v) => ({ ...v })) };
        for (const l of lines) {
          if (next.variants.length && l.variantId) {
            next = { ...next, variants: next.variants.map((v) => (v.id === l.variantId ? { ...v, stock: Math.max(0, v.stock - l.qty) } : v)) };
          } else {
            next = { ...next, stock: Math.max(0, next.stock - l.qty) };
          }
        }
        return next;
      }),
    }));
    setDraft([]); setReference(''); setPayment(''); setFrame(null);
    setNotice(`${sale.code} registrada · ${totalUnits} unidad(es) · ${money(total)}`);
    setError('');
  };

  const pending = state.sales.filter((s) => !s.synced).length + state.movements.filter((m) => !m.synced).length;

  return (
    <div>
      <header className="topbar">
        <span className="brand">UBI · CAJA</span>
        <a href="/desktop.html" className="badge" style={{ textDecoration: 'none' }}>← Catálogo y productos</a>
        <span className={`badge ${pending ? 'warn' : ''}`}>{pending ? `${pending} pendiente(s)` : 'Sincronizado'}</span>
        <div className="user-wrap">
          <button type="button" className="user-trigger" onClick={() => setUserMenuOpen((o) => !o)} aria-label="Menú de usuario">
            <span className="user-avatar">UB</span>
            <span className="user-id"><strong>{state.user}</strong><small>{state.userEmail}</small></span>
            <span className="user-caret">▾</span>
          </button>
          {userMenuOpen && (
            <div className="user-menu" role="menu">
              <div className="user-menu-head"><span className="user-avatar">UB</span><div><strong>{state.user}</strong><small>{state.userEmail}</small></div></div>
              <div className="user-menu-section">
                <p className="user-menu-label">Tema</p>
                <div className="theme-switch">
                  {(['light', 'dark', 'system'] as ThemePref[]).map((v) => (
                    <button key={v} type="button" className={state.theme === v ? 'on' : ''} onClick={() => setState((s) => ({ ...s, theme: v }))}>
                      {v === 'light' ? '☀ Claro' : v === 'dark' ? '☾ Oscuro' : '▣ Sistema'}
                    </button>
                  ))}
                </div>
              </div>
              <button type="button" className="user-menu-item" onClick={() => { setUserMenuOpen(false); window.location.href = '/desktop.html'; }}>Catálogo y productos</button>
            </div>
          )}
        </div>
      </header>

      <main className="wrap">
        {error && <p className="err">{error}</p>}
        {notice && <p className="ok">{notice}</p>}

        {/* 1 · CAPTURA: solo produce una imagen */}
        <section className="card" style={{ marginBottom: 16 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div>
              <h2>Caja</h2>
              <p className="muted">Captura el producto o búscalo. Tú eliges y confirmas cada salida.</p>
            </div>
            <button type="button" className="btn" onClick={() => void openCamera()}>Abrir cámara</button>
          </div>

          {cameraOpen && (
            <div className="modal-backdrop" role="dialog" aria-modal="true">
              <div className="modal">
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <h3>Capturar producto</h3>
                  <button type="button" className="btn secondary" onClick={stopCamera}>Cerrar</button>
                </div>
                <video ref={videoRef} playsInline muted className="cam-video" />
                <button type="button" className="btn" onClick={capture}>Capturar imagen</button>
              </div>
            </div>
          )}

          {frame && (
            <div className="row" style={{ marginTop: 12, alignItems: 'flex-start' }}>
              <img src={frame} alt="Imagen capturada" style={{ width: 120, borderRadius: 10, border: '1px solid var(--border)' }} />
              <div style={{ flex: 1 }}>
                <p className="muted">Imagen capturada. No se descontó nada: elige abajo el producto y la cantidad correctos.</p>
                <button type="button" className="btn secondary" onClick={() => setFrame(null)}>Quitar imagen</button>
              </div>
            </div>
          )}
        </section>

        {/* 2 · SELECCIÓN: candidatos con stock real, confirmación humana */}
        <section className="card" style={{ marginBottom: 16 }}>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 12 }}>
            <h3>Productos con stock ({list.length})</h3>
            <input className="input" style={{ maxWidth: 280 }} placeholder="Buscar por nombre, talla o SPU…" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          {visible.length === 0 ? (
            <p className="muted">No hay productos con stock para ese filtro.</p>
          ) : (
            <div style={{ display: 'grid', gap: 8 }}>
              {visible.map((c) => {
                const picked = draft.find((l) => l.productId === c.product.id && l.variantId === c.variantId);
                return (
                  <div key={`${c.product.id}:${c.variantId ?? 'base'}`} className="row" style={{ justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>
                    <div className="row" style={{ flex: 1 }}>
                      {c.photo
                        ? <img src={c.photo} alt="" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 8 }} />
                        : <div style={{ width: 44, height: 44, borderRadius: 8, background: 'var(--soft)' }} />}
                      <div>
                        <strong>{c.label}</strong>
                        <div className="muted">{c.product.spu} · quedan {c.stock} · {money(c.price)}</div>
                      </div>
                    </div>
                    <button type="button" className={picked ? 'btn' : 'btn secondary'} onClick={() => addLine(c.product.id, c.variantId)}>
                      {picked ? `Agregado (${picked.qty}) +` : '+ Agregar'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 3 · CIERRE: validación total + descuento atómico */}
        <section className="card">
          <h3>Venta</h3>
          {detailed.length === 0 ? (
            <p className="muted">Sin productos seleccionados.</p>
          ) : (
            <>
              {detailed.map((l) => (
                <div className="cartline" key={`${l.productId}:${l.variantId ?? 'base'}`}>
                  <span>{l.label}<br /><span className="muted">{money(l.price)} c/u · quedan {l.stock}</span></span>
                  <span className="qty">
                    <button type="button" onClick={() => setQty(l.productId, l.variantId, l.qty - 1)}>−</button>
                    <strong>{l.qty}</strong>
                    <button type="button" onClick={() => setQty(l.productId, l.variantId, l.qty + 1)}>+</button>
                    <span>{money(l.price * l.qty)}</span>
                  </span>
                </div>
              ))}
              <div className="row" style={{ marginTop: 12 }}>
                <select className="input" style={{ maxWidth: 170 }} value={payment} onChange={(e) => setPayment(e.target.value)}>
                  <option value="">Pago (opcional)</option>
                  <option>Pago móvil</option><option>Efectivo</option><option>Transferencia</option><option>Tarjeta</option>
                </select>
                <input className="input" style={{ maxWidth: 200 }} placeholder="Referencia (opcional)" value={reference} onChange={(e) => setReference(e.target.value)} />
                <strong style={{ marginLeft: 'auto' }}>{totalUnits} ud. · {money(total)}</strong>
                <button type="button" className="btn" onClick={registrar}>Registrar salida</button>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
