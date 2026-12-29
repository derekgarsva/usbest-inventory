# UCBS Inventory

Sistema de inventario y punto de venta para negocios informales venezolanos.
Local-first: funciona sin internet, sincroniza cuando hay señal.

## Arquitectura

- **Android nativo (Kotlin)**: SQLite local, cámara para reconocimiento de productos, autenticación biométrica.
- **Web (React/Vite)**: Panel de administración y punto de venta desde escritorio.
- **API (Node.js/TypeScript)**: Motor de sincronización, autenticación y lógica de negocio.
- **SQLite (local) ↔ PostgreSQL (nube)**: Datos locales primero, sincronización asíncrona.

## Estructura

```
usbest-inventory/
├── apps/android/          # App nativa Android
├── apps/web/              # Panel web y PWA
├── packages/api/          # API de sincronización y lógica
├── packages/shared/       # Tipos compartidos (TypeScript)
└── docs/                  # Documentación de arquitectura
```

## Reglas de oro

- **Sin facturas fiscales**: notas de venta internas.
- **Primero el celular**: funciona sin luz ni señal.
- **Tres acciones en pantalla principal**: Vender, Recibir Stock, Dañado/Pérdida.
- **Confirmación humana**: el reconocimiento visual sugiere, el humano confirma.
- **Escrituras atómicas**: una venta no se registra dos veces.
