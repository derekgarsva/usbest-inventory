# Arquitectura UCBS Inventory

## Principios

1. **El celular es la fuente de verdad** mientras no haya conexión.
2. **Una venta es una nota de venta**, no una factura fiscal.
3. **Inventario nunca baja sin registro de salida**.
4. **Sincronización asíncrona**: nunca bloquea la venta por falta de internet.
5. **Tres acciones en pantalla principal**: Vender, Recibir Stock, Dañado/Pérdida.

## Modelo de Datos

### Tabla: products
- id (UUID), store_id, spu_code (código corto ej. VP53E7T), name, category, sku, image_url, description, cost_price, sale_price, stock, min_stock, is_active, created_at, updated_at

### Tabla: sales
- id (UUID), store_id, user_id, total_amount, currency, payment_method, payment_reference, customer_name, customer_phone, status, created_at, synced_at, device_id

### Tabla: sale_items
- id (UUID), sale_id, product_id, variant_id, product_name_snapshot, price_snapshot, quantity, subtotal

### Tabla: stock_movements
- id (UUID), store_id, product_id, variant_id, movement_type (sale/restock/damage/loss/adjustment), quantity_change, reason, user_id, reference_id, created_at, synced_at

### Tabla: sync_queue
- id (UUID), store_id, entity_type, entity_id, action, payload (JSON), created_at, attempts, last_error

### Tabla: users
- id (UUID), email, name, role (owner/employee), auth_method, is_active

### Tabla: stores
- id (UUID), name, slug, owner_user_id, currency, created_at

### Tabla: devices
- id (UUID), store_id, device_name, public_key, last_seen_at, is_active

## Flujo de Sincronización

1. Cada acción local se escribe en SQLite inmediatamente.
2. Cada acción se añade a `sync_queue`.
3. Cuando hay señal, se suben los pendientes uno por uno.
4. Si falla, se reintenta con backoff exponencial.
5. Si se sincronizó, se marca `synced_at`.

## Seguridad

- Autenticación nativa de Android (huella, rostro, PIN).
- Cierre automático tras 15 minutos de inactividad.
- Llave pública por dispositivo para firmar eventos.
- Todo el tráfico UBP ↔ UBW va firmado con HMAC.
