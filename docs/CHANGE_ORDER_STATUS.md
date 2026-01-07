# Cambiar Estado de Pedidos y Notificar Clientes

## Resumen

Cuando cambias el estado de un pedido **directamente en la base de datos**, el cliente **NO recibe notificación automáticamente**. 

Para notificar al cliente cuando cambias el estado desde cualquier lugar (BD, panel web, API, etc.), usa la función `changeOrderStatusAndNotify`.

## Formas de Cambiar el Estado

### 1. Desde WhatsApp (Bot)
La tienda puede escribir comandos como:
- `"procesando pedido 38"` → Cambia a `processing` y notifica
- `"entregado pedido 38"` → Cambia a `delivered` y notifica
- `"cancelar pedido 38"` → Cambia a `cancelled` y notifica

### 2. Desde Código/API/Panel Web

Usa la función `changeOrderStatusAndNotify`:

```javascript
import { changeOrderStatusAndNotify } from './src/orders/orderNotifications.js';

// Cambiar estado y notificar al cliente
const result = await changeOrderStatusAndNotify(
    '6952ce7239b3c5e731cb5464', // orderId
    'delivered',                  // nuevo estado
    { notifyCustomer: true }      // opciones
);

if (result.success) {
    console.log('Estado actualizado y cliente notificado');
    console.log('Orden:', result.orderNumber);
} else {
    console.error('Error:', result.error);
}
```

### 3. Desde la Base de Datos (MongoDB)

**IMPORTANTE:** Si cambias el estado directamente en MongoDB, **NO se notifica automáticamente**.

Para notificar, tienes dos opciones:

#### Opción A: Usar un Script de Node.js

Crea un script que cambie el estado y notifique:

```javascript
// scripts/changeOrderStatus.js
import { changeOrderStatusAndNotify } from '../src/orders/orderNotifications.js';

const orderId = '6952ce7239b3c5e731cb5464';
const newStatus = 'delivered';

const result = await changeOrderStatusAndNotify(orderId, newStatus, {
    notifyCustomer: true
});

console.log('Resultado:', result);
```

Ejecuta: `node scripts/changeOrderStatus.js`

#### Opción B: Llamar desde una API/Endpoint

Si tienes un panel web o API, crea un endpoint que use esta función:

```javascript
// En tu API
app.post('/api/orders/:orderId/status', async (req, res) => {
    const { orderId } = req.params;
    const { status } = req.body;
    
    const result = await changeOrderStatusAndNotify(orderId, status, {
        notifyCustomer: true
    });
    
    if (result.success) {
        res.json({ success: true, order: result.updatedOrder });
    } else {
        res.status(400).json({ error: result.error });
    }
});
```

## Parámetros de `changeOrderStatusAndNotify`

```javascript
changeOrderStatusAndNotify(orderId, newStatus, options)
```

- **orderId** (string): ID del pedido (ObjectId string de MongoDB)
- **newStatus** (string): Nuevo estado (`pending`, `confirmed`, `processing`, `delivered`, `cancelled`)
- **options** (object, opcional):
  - `notifyCustomer` (boolean, default: `true`): Si notificar al cliente
  - `notifyStore` (boolean, default: `false`): Si notificar a la tienda (futuro)

## Retorno

```javascript
{
    success: true,
    orderId: "6952ce7239b3c5e731cb5464",
    orderNumber: 38,
    newStatus: "delivered",
    updatedOrder: { ... }, // Objeto completo del pedido actualizado
    customerNotified: true,
    customerNotifyError: null
}
```

## Estados Válidos

- `pending` - Pendiente
- `confirmed` - Pago confirmado
- `processing` - En proceso
- `delivered` - Entregado
- `cancelled` - Cancelado

## Ejemplos de Uso

### Ejemplo 1: Cambiar a "entregado"
```javascript
const result = await changeOrderStatusAndNotify(
    '6952ce7239b3c5e731cb5464',
    'delivered'
);
```

### Ejemplo 2: Cambiar sin notificar (solo BD)
```javascript
const result = await changeOrderStatusAndNotify(
    '6952ce7239b3c5e731cb5464',
    'processing',
    { notifyCustomer: false }
);
```

### Ejemplo 3: Desde un script
```javascript
import { changeOrderStatusAndNotify } from './src/orders/orderNotifications.js';

async function main() {
    // Leer orderId desde argumentos o archivo
    const orderId = process.argv[2];
    const status = process.argv[3] || 'delivered';
    
    const result = await changeOrderStatusAndNotify(orderId, status);
    
    if (result.success) {
        console.log(`✅ Pedido #${result.orderNumber} actualizado a "${status}"`);
        console.log(`📱 Cliente notificado: ${result.customerNotified ? 'Sí' : 'No'}`);
    } else {
        console.error(`❌ Error: ${result.error}`);
    }
}

main();
```

Uso: `node script.js 6952ce7239b3c5e731cb5464 delivered`

## Notas Importantes

1. **El cliente de WhatsApp debe estar conectado** para que las notificaciones funcionen
2. Si cambias el estado directamente en MongoDB, el cliente **NO será notificado**
3. Usa `changeOrderStatusAndNotify` cuando necesites cambiar el estado desde fuera del bot de WhatsApp
4. La función maneja errores y retorna información detallada sobre el resultado




