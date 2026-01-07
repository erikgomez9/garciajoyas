/**
 * Utilidad para formatear tickets de pedidos que se envían a las tiendas
 * Proporciona una estructura clara y profesional para los tickets
 */

/**
 * Formatea un ticket de pedido para enviar a la tienda
 * @param {Object} options - Opciones para formatear el ticket
 * @param {string} options.orderNumber - Número de folio del pedido
 * @param {string} options.storeName - Nombre de la tienda
 * @param {Date} options.date - Fecha del pedido
 * @param {Object} options.customerInfo - Información del cliente
 * @param {string} options.customerInfo.name - Nombre del cliente
 * @param {string} options.customerInfo.phone - Teléfono del cliente
 * @param {string} options.customerInfo.address - Dirección del cliente
 * @param {string} [options.customerInfo.notes] - Notas o referencias adicionales
 * @param {Object} [options.customerInfo.addressData] - Datos estructurados de dirección
 * @param {Array} options.items - Array de productos del pedido
 * @param {string} options.items[].name - Nombre del producto
 * @param {number} options.items[].quantity - Cantidad
 * @param {number} options.items[].price - Precio unitario
 * @param {number} options.total - Total del pedido
 * @param {string} [options.origin] - Origen del pedido ('whatsapp' | 'web' | 'otro')
 * @param {string} [options.priceMode] - Modo de precio ('menudeo' | 'mayoreo')
 * @param {number} [options.subtotalMenudeo] - Subtotal en modo menudeo (si aplica)
 * @param {number} [options.subtotalMayoreo] - Subtotal en modo mayoreo (si aplica)
 * @returns {string} Ticket formateado
 */
export function formatStoreTicket(options) {
    const {
        orderNumber,
        storeName,
        date,
        customerInfo,
        items,
        total,
        origin = 'whatsapp',
        priceMode,
        subtotalMenudeo,
        subtotalMayoreo
    } = options;

    // Formatear fecha y hora
    const dateStr = date.toLocaleDateString('es-MX', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    });
    const timeStr = date.toLocaleTimeString('es-MX', {
        hour: '2-digit',
        minute: '2-digit'
    });

    // Determinar emoji y texto según el origen
    const originInfo = {
        whatsapp: { emoji: '💬', text: 'WhatsApp' },
        web: { emoji: '🌐', text: 'Catálogo Web' },
        otro: { emoji: '📱', text: 'Otro' }
    };
    const originData = originInfo[origin] || originInfo.otro;

    // Construir el ticket
    let ticket = '';

    // ==========================================
    // ENCABEZADO
    // ==========================================
    ticket += '╔═══════════════════════════════════════╗\n';
    ticket += '║     🔔 *NUEVO PEDIDO RECIBIDO* 🔔     ║\n';
    ticket += '╚═══════════════════════════════════════╝\n\n';

    // ==========================================
    // INFORMACIÓN DEL PEDIDO
    // ==========================================
    ticket += '📋 *INFORMACIÓN DEL PEDIDO*\n';
    ticket += '─────────────────────────────────────\n';
    ticket += `*Folio:* #${orderNumber}\n`;
    ticket += `*Fecha:* ${dateStr}\n`;
    ticket += `*Hora:* ${timeStr}\n`;
    if (storeName) {
        ticket += `*Tienda:* ${storeName}\n`;
    }
    ticket += `*Origen:* ${originData.emoji} ${originData.text}\n`;
    ticket += `*Estado:* ⏳ Pendiente\n\n`;

    // ==========================================
    // INFORMACIÓN DEL CLIENTE
    // ==========================================
    ticket += '👤 *DATOS DEL CLIENTE*\n';
    ticket += '─────────────────────────────────────\n';
    ticket += `*Nombre:* ${customerInfo.name || 'No proporcionado'}\n`;
    ticket += `*Teléfono:* ${customerInfo.phone || 'No proporcionado'}\n`;
    
    // Dirección estructurada si está disponible
    if (customerInfo.addressData) {
        const addr = customerInfo.addressData;
        ticket += `\n*Dirección completa:*\n`;
        if (addr.street) ticket += `   📍 Calle: ${addr.street}\n`;
        if (addr.colony) ticket += `   🏘️ Colonia: ${addr.colony}\n`;
        if (addr.city) ticket += `   🏙️ Ciudad: ${addr.city}\n`;
        if (addr.state) ticket += `   🗺️ Estado: ${addr.state}\n`;
        if (addr.zipCode) ticket += `   📮 CP: ${addr.zipCode}\n`;
        if (addr.fullAddress) {
            ticket += `\n   📍 *Dirección completa:*\n   ${addr.fullAddress}\n`;
        }
    } else {
        ticket += `*Dirección:* ${customerInfo.address || 'No proporcionada'}\n`;
    }
    
    // Referencias o notas
    const references = customerInfo.addressData?.references || customerInfo.notes;
    if (references) {
        ticket += `\n*Referencias/Notas:*\n   ${references}\n`;
    }
    ticket += '\n';

    // ==========================================
    // PRODUCTOS
    // ==========================================
    ticket += '🛍️ *PRODUCTOS SOLICITADOS*\n';
    ticket += '─────────────────────────────────────\n';
    
    if (!items || items.length === 0) {
        ticket += '⚠️ No hay productos en el pedido\n\n';
    } else {
        items.forEach((item, index) => {
            const itemName = item.name || item.productName || 'Producto sin nombre';
            const quantity = item.quantity || 1;
            const unitPrice = item.price || item.unitPrice || 0;
            const subtotal = unitPrice * quantity;
            
            ticket += `${index + 1}. *${itemName}*\n`;
            ticket += `   └─ Cantidad: ${quantity} unidad${quantity > 1 ? 'es' : ''}\n`;
            ticket += `   └─ Precio unitario: $${unitPrice.toFixed(2)}\n`;
            ticket += `   └─ Subtotal: $${subtotal.toFixed(2)}\n`;
            
            // Agregar información de precio si hay modo de precio
            if (priceMode && item.priceMenudeo && item.priceMayoreo) {
                if (priceMode === 'mayoreo' && item.priceMayoreo !== item.priceMenudeo) {
                    ticket += `   └─ 💰 Precio mayoreo aplicado\n`;
                }
            }
            
            if (index < items.length - 1) {
                ticket += '\n';
            }
        });
        ticket += '\n';
    }

    // ==========================================
    // RESUMEN FINANCIERO
    // ==========================================
    ticket += '💰 *RESUMEN FINANCIERO*\n';
    ticket += '─────────────────────────────────────\n';
    
    // Mostrar subtotales si hay información de menudeo/mayoreo
    if (subtotalMenudeo !== undefined && subtotalMayoreo !== undefined && priceMode) {
        if (priceMode === 'mayoreo') {
            ticket += `Subtotal (menudeo): $${subtotalMenudeo.toFixed(2)}\n`;
            ticket += `Subtotal (mayoreo): $${subtotalMayoreo.toFixed(2)} ✅\n`;
            ticket += `Ahorro: $${(subtotalMenudeo - subtotalMayoreo).toFixed(2)}\n`;
        } else {
            ticket += `Subtotal: $${subtotalMenudeo.toFixed(2)}\n`;
            const faltante = 500 - subtotalMenudeo;
            if (faltante > 0) {
                ticket += `💡 Faltan $${faltante.toFixed(2)} para aplicar mayoreo\n`;
            }
        }
        ticket += '\n';
    }
    
    ticket += `*TOTAL A COBRAR:* $${total.toFixed(2)}\n`;
    ticket += '─────────────────────────────────────\n\n';

    // ==========================================
    // INSTRUCCIONES
    // ==========================================
    ticket += '📌 *ACCIONES REQUERIDAS*\n';
    ticket += '─────────────────────────────────────\n';
    ticket += '1️⃣ Contactar al cliente para confirmar\n';
    ticket += '2️⃣ Verificar disponibilidad de productos\n';
    ticket += '3️⃣ Coordinar método de pago\n';
    ticket += '4️⃣ Programar entrega\n\n';

    // ==========================================
    // PIE DE PÁGINA
    // ==========================================
    ticket += '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n';
    ticket += `📅 Pedido recibido el ${dateStr} a las ${timeStr}\n`;
    ticket += `🔢 Folio: #${orderNumber}\n`;
    ticket += '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n';

    return ticket;
}

/**
 * Formatea un ticket simplificado (versión compacta)
 * Útil cuando el mensaje es muy largo
 */
export function formatStoreTicketCompact(options) {
    const {
        orderNumber,
        date,
        customerInfo,
        items,
        total,
        origin = 'whatsapp'
    } = options;

    const dateStr = date.toLocaleDateString('es-MX', {
        year: 'numeric',
        month: 'short',
        day: 'numeric'
    });
    const timeStr = date.toLocaleTimeString('es-MX', {
        hour: '2-digit',
        minute: '2-digit'
    });

    const originInfo = {
        whatsapp: '💬',
        web: '🌐',
        otro: '📱'
    };

    let ticket = `🔔 *NUEVO PEDIDO* ${originInfo[origin] || originInfo.otro}\n\n`;
    ticket += `📋 Folio: #${orderNumber}\n`;
    ticket += `📅 ${dateStr} ${timeStr}\n\n`;
    ticket += `👤 *Cliente:*\n`;
    ticket += `${customerInfo.name || 'N/A'}\n`;
    ticket += `📱 ${customerInfo.phone || 'N/A'}\n`;
    ticket += `📍 ${customerInfo.address || customerInfo.addressData?.fullAddress || 'N/A'}\n\n`;
    
    if (items && items.length > 0) {
        ticket += `🛍️ *Productos (${items.length}):*\n`;
        items.forEach((item, i) => {
            const qty = item.quantity || 1;
            const price = item.price || item.unitPrice || 0;
            ticket += `${i + 1}. ${item.name || item.productName} x${qty} = $${(qty * price).toFixed(2)}\n`;
        });
    }
    
    ticket += `\n💰 *TOTAL: $${total.toFixed(2)}*\n`;
    ticket += `\n💡 Contacta al cliente para confirmar.`;

    return ticket;
}





