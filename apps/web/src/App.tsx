import { useState } from 'react';

function App() {
  const [view, setView] = useState<'dashboard' | 'sales' | 'products' | 'settings'>('dashboard');

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <header className="border-b border-gray-200 bg-white px-6 py-4">
        <h1 className="text-xl font-bold">UCBS Inventory</h1>
        <nav className="flex gap-4 mt-2">
          <button onClick={() => setView('dashboard')} className="text-sm underline">Dashboard</button>
          <button onClick={() => setView('sales')} className="text-sm underline">Vender</button>
          <button onClick={() => setView('products')} className="text-sm underline">Productos</button>
          <button onClick={() => setView('settings')} className="text-sm underline">Ajustes</button>
        </nav>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8">
        {view === 'dashboard' && <Dashboard />}
        {view === 'sales' && <Sales />}
        {view === 'products' && <Products />}
        {view === 'settings' && <Settings />}
      </main>
    </div>
  );
}

function Dashboard() {
  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">Dashboard</h2>
      <p className="text-gray-600">Bienvenido a tu panel de inventario.</p>
      <div className="grid gap-4 md:grid-cols-3">
        <div className="p-4 bg-white border border-gray-200 rounded-lg">
          <p className="text-xs text-gray-500 uppercase">Ventas hoy</p>
          <p className="text-2xl font-bold">$0</p>
        </div>
        <div className="p-4 bg-white border border-gray-200 rounded-lg">
          <p className="text-xs text-gray-500 uppercase">Productos</p>
          <p className="text-2xl font-bold">0</p>
        </div>
        <div className="p-4 bg-white border border-gray-200 rounded-lg">
          <p className="text-xs text-gray-500 uppercase">Stock bajo</p>
          <p className="text-2xl font-bold">0</p>
        </div>
      </div>
    </div>
  );
}

function Sales() {
  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">Vender</h2>
      <p className="text-gray-600">Escanea o busca un producto y define la cantidad.</p>
      <div className="p-4 bg-white border border-gray-200 rounded-lg">
        <p className="text-sm text-gray-500">Pronto: lector de cámara y selección rápida.</p>
      </div>
    </div>
  );
}

function Products() {
  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">Productos</h2>
      <p className="text-gray-600">Gestiona tu catálogo y stock.</p>
    </div>
  );
}

function Settings() {
  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold">Ajustes</h2>
      <p className="text-gray-600">Configuración de tienda y usuarios.</p>
    </div>
  );
}
