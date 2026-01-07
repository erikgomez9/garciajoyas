// Historial de pedidos del usuario
import { getDatabaseConnection } from '../database/connection.js';
import mongoose from 'mongoose';
import { logger } from '../utils/logger.js';

/**
 * Obtiene el historial de pedidos de un usuario
 * Busca SOLO por userWhatsAppId para asegurar que solo se muestren los pedidos del usuario
 */
export async function getUserOrderHistory(userId, limit = 10) {
    try {
        await getDatabaseConnection();
        const db = mongoose.connection.db;
        
        // Normalizar userId: quitar @c.us si existe para búsqueda consistente
        const normalizedUserId = userId.includes('@') ? userId.split('@')[0] : userId;
        
        // Extraer número de teléfono del userId (últimos 10 dígitos)
        const userIdDigits = normalizedUserId.replace(/\D/g, '');
        const phoneNumber = userIdDigits.length >= 10 ? userIdDigits.slice(-10) : null;
        
        logger.info('[getUserOrderHistory] Buscando pedidos del usuario', { 
            userId, 
            normalizedUserId,
            originalUserId: userId,
            phoneNumber
        });
        
        // Construir query que busque por userWhatsAppId Y por teléfono del cliente
        // Esto cubre casos donde el pedido se guardó con o sin @c.us, o por teléfono
        const query = {
            $or: [
                { userWhatsAppId: normalizedUserId },
                { userWhatsAppId: `${normalizedUserId}@c.us` },
                { userWhatsAppId: userId } // También el formato original por si acaso
            ]
        };
        
        // Si tenemos número de teléfono, buscar también por teléfono del cliente
        // Esto es útil para pedidos creados desde el catálogo web o pedidos antiguos
        if (phoneNumber) {
            query.$or.push(
                { 'customerInfo.phone': phoneNumber },
                { 'customerInfo.phone': { $regex: new RegExp(phoneNumber + '$') } },
                { 'customerInfo.phone': `52${phoneNumber}` },
                { 'customerInfo.phone': `521${phoneNumber}` }
            );
        }
        
        logger.info('[getUserOrderHistory] Query:', JSON.stringify(query));
        
        const orders = await db.collection('orders')
            .find(query)
            .sort({ createdAt: -1 })
            .limit(limit * 3) // Buscar más para compensar posibles duplicados o filtrado
            .toArray();
        
        logger.info('[getUserOrderHistory] Pedidos encontrados en BD (antes de filtrar)', { 
            userId: normalizedUserId, 
            count: orders.length,
            orderNumbers: orders.map(o => o.orderNumber),
            userWhatsAppIds: orders.map(o => o.userWhatsAppId || 'NO_ID'),
            hasPhoneNumber: !!phoneNumber
        });
        
        // Filtrar adicionalmente para asegurar que todos los pedidos pertenecen al usuario
        // Comparar normalizando ambos lados (sin @c.us) Y por teléfono
        const validOrders = orders.filter(order => {
            let matches = false;
            
            // Verificar por userWhatsAppId
            const orderUserId = order.userWhatsAppId;
            if (orderUserId) {
                const normalizedOrderUserId = orderUserId.includes('@') ? orderUserId.split('@')[0] : orderUserId;
                matches = normalizedOrderUserId === normalizedUserId;
            }
            
            // Si no coincide por userWhatsAppId, verificar por teléfono
            if (!matches && phoneNumber && order.customerInfo) {
                const customerPhone = typeof order.customerInfo === 'object' 
                    ? order.customerInfo.phone 
                    : (order.customerInfo.match(/Teléfono[:\s]+([^\n]+)/i)?.[1] || '').trim().replace(/\D/g, '');
                
                if (customerPhone) {
                    const customerPhoneDigits = customerPhone.replace(/\D/g, '');
                    const last10Customer = customerPhoneDigits.slice(-10);
                    matches = last10Customer === phoneNumber;
                }
            }
            
            if (!matches) {
                logger.debug('[getUserOrderHistory] Pedido descartado', {
                    orderId: order._id,
                    orderUserId: orderUserId || 'NO_ID',
                    orderPhone: typeof order.customerInfo === 'object' ? order.customerInfo.phone : 'N/A',
                    expectedUserId: normalizedUserId,
                    expectedPhone: phoneNumber
                });
            }
            
            return matches;
        });
        
        // Eliminar duplicados por orderNumber (por si acaso)
        const uniqueOrders = [];
        const seenOrderNumbers = new Set();
        for (const order of validOrders) {
            const orderNum = order.orderNumber || order._id.toString();
            if (!seenOrderNumbers.has(orderNum)) {
                seenOrderNumbers.add(orderNum);
                uniqueOrders.push(order);
            }
        }
        
        // Limitar resultados finales
        const limitedOrders = uniqueOrders.slice(0, limit);
        
        logger.info('[getUserOrderHistory] Pedidos válidos después del filtro', { 
            userId: normalizedUserId,
            totalFiltered: validOrders.length,
            uniqueCount: uniqueOrders.length,
            limited: limitedOrders.length,
            orderNumbers: limitedOrders.map(o => o.orderNumber)
        });
        
        return limitedOrders.map(order => ({
            orderId: order._id.toString(),
            orderNumber: order.orderNumber || null,
            status: order.status || 'pending',
            total: order.total || 0,
            items: order.items || [],
            createdAt: order.createdAt,
            customerInfo: order.customerInfo || {},
            storeId: order.storeId ? order.storeId.toString() : null,
            userWhatsAppId: order.userWhatsAppId // Incluir para debug
        }));
    } catch (error) {
        logger.error('Error obteniendo historial de pedidos', { userId, error: error.message, stack: error.stack });
        return [];
    }
}

/**
 * Obtiene un pedido específico por ID o por número de pedido
 * @param {string} orderIdOrNumber - ID del pedido o número de pedido
 * @param {string|null} userId - ID de WhatsApp del usuario (opcional, para validar propiedad)
 */
export async function getOrderById(orderIdOrNumber, userId = null) {
    try {
        await getDatabaseConnection();
        const db = mongoose.connection.db;
        
        // Intentar buscar por ObjectId primero
        let query = {};
        try {
            query._id = new mongoose.Types.ObjectId(orderIdOrNumber);
        } catch {
            // Si no es un ObjectId válido, buscar por orderNumber
            query.orderNumber = parseInt(orderIdOrNumber) || null;
        }
        
        const order = await db.collection('orders').findOne(query);
        
        if (!order) return null;
        
        // Si se proporciona userId, validar que el pedido pertenezca al usuario
        if (userId) {
            let belongsToUser = false;
            
            // Verificar por userWhatsAppId
            if (order.userWhatsAppId === userId) {
                belongsToUser = true;
            }
            
            // Verificar por teléfono si no coincide por userWhatsAppId
            if (!belongsToUser && order.customerInfo) {
                const customerPhone = typeof order.customerInfo === 'object' 
                    ? order.customerInfo.phone 
                    : (order.customerInfo.match(/Teléfono[:\s]+([^\n]+)/i)?.[1] || '').trim().replace(/\D/g, '');
                
                if (customerPhone) {
                    // Extraer número del userId
                    const userIdDigits = userId.replace(/\D/g, '');
                    const last10UserId = userIdDigits.slice(-10);
                    const last10Customer = customerPhone.slice(-10);
                    
                    if (last10UserId === last10Customer) {
                        belongsToUser = true;
                    }
                }
            }
            
            if (!belongsToUser) {
                logger.warn('Intento de acceso a pedido no autorizado', { orderIdOrNumber, userId });
                return null;
            }
        }
        
        return {
            orderId: order._id.toString(),
            orderNumber: order.orderNumber || null,
            status: order.status || 'pending',
            total: order.total || 0,
            items: order.items || [],
            createdAt: order.createdAt,
            updatedAt: order.updatedAt,
            customerInfo: order.customerInfo || {},
            storeId: order.storeId ? order.storeId.toString() : null
        };
    } catch (error) {
        logger.error('Error obteniendo pedido', { orderIdOrNumber, error: error.message });
        return null;
    }
}

/**
 * Formatea el historial de pedidos para mostrar en WhatsApp
 * @param {Array} orders - Array de pedidos
 * @param {boolean} includeButtons - Si incluir información para botones (default: false)
 * @returns {Object|string} Objeto con text y sections si includeButtons, sino solo texto
 */
export function formatOrderHistory(orders, includeButtons = false) {
    if (orders.length === 0) {
        const noOrdersText = '📋 *TUS PEDIDOS*\n\n' +
            'Aún no tienes pedidos registrados.\n\n' +
            '💡 *¿Te gustaría hacer tu primer pedido?*\n' +
            '   • "catálogo" - Ver productos\n' +
            '   • "tiendas" - Ver tiendas disponibles\n\n' +
            '¡Estamos aquí para ayudarte! 😊';
        
        return includeButtons ? {
            text: noOrdersText,
            sections: null
        } : noOrdersText;
    }
    
    const statusEmoji = {
        'pending': '⏳',
        'confirmed': '✅',
        'processing': '🔄',
        'delivered': '📦',
        'cancelled': '❌'
    };
    
    const statusText = {
        'pending': 'Pendiente',
        'confirmed': 'Confirmado',
        'processing': 'En proceso',
        'delivered': 'Entregado',
        'cancelled': 'Cancelado'
    };
    
    let text = `📋 *TUS PEDIDOS* (${orders.length})\n\n`;
    
    // Mostrar solo los primeros 5 pedidos en el texto
    const displayOrders = orders.slice(0, 5);
    
    displayOrders.forEach((order, index) => {
        try {
            const emoji = statusEmoji[order.status] || '📋';
            const orderNum = order.orderNumber || order.orderId?.slice(-6) || 'N/A';
            const date = order.createdAt ? new Date(order.createdAt).toLocaleDateString('es-MX', {
                year: 'numeric',
                month: 'short',
                day: 'numeric'
            }) : 'Fecha no disponible';
            
            text += `${index + 1}. ${emoji} *Pedido #${orderNum}*\n`;
            text += `   📊 Estado: ${statusText[order.status] || order.status || 'N/A'}\n`;
            text += `   💰 Total: $${(order.total || 0).toFixed(2)}\n`;
            text += `   📅 Fecha: ${date}\n`;
            text += `   🛍️ Productos: ${(order.items && Array.isArray(order.items) ? order.items.length : 0)}\n\n`;
        } catch (error) {
            logger.error('Error formateando pedido en historial', { orderId: order.orderId, error: error.message });
            // Continuar con el siguiente pedido
        }
    });
    
    if (orders.length > 5) {
        text += `... y ${orders.length - 5} pedido${orders.length - 5 > 1 ? 's' : ''} más\n\n`;
    }
    
    if (includeButtons && orders.length > 0) {
        // Crear secciones para botones interactivos
        const sections = [{
            title: "Ver detalles de pedido",
            rows: displayOrders.map((order, index) => {
                try {
                    const emoji = statusEmoji[order.status] || '📋';
                    const orderNum = order.orderNumber || order.orderId?.slice(-6) || 'N/A';
                    const date = order.createdAt ? new Date(order.createdAt).toLocaleDateString('es-MX', {
                        month: 'short',
                        day: 'numeric'
                    }) : 'N/A';
                    
                    return {
                        id: `order_detail_${order.orderNumber || order.orderId || 'unknown'}`,
                        title: `${emoji} Pedido #${orderNum}`,
                        description: `$${(order.total || 0).toFixed(2)} • ${date} • ${statusText[order.status] || order.status || 'N/A'}`
                    };
                } catch (error) {
                    logger.error('Error creando botón de pedido', { orderId: order.orderId, error: error.message });
                    return {
                        id: `order_detail_${order.orderId || 'unknown'}`,
                        title: `📋 Pedido #${order.orderNumber || 'N/A'}`,
                        description: 'Ver detalles'
                    };
                }
            }).filter(row => row !== null) // Filtrar filas nulas si hay error
        }];
        
        text += `👇 *Toca un pedido para ver sus detalles*`;
        
        return {
            text: text,
            sections: sections
        };
    }
    
    text += `💡 Toca un pedido arriba o escribe "pedido [número]" para ver detalles.`;
    
    return includeButtons ? { text, sections: null } : text;
}

/**
 * Formatea los detalles de un pedido
 */
export function formatOrderDetails(order) {
    if (!order) {
        return '❌ Pedido no encontrado.';
    }
    
    const statusEmoji = {
        'pending': '⏳',
        'confirmed': '✅',
        'processing': '🔄',
        'delivered': '📦',
        'cancelled': '❌'
    };
    
    const statusText = {
        'pending': 'Pendiente',
        'confirmed': 'Confirmado',
        'processing': 'En proceso',
        'delivered': 'Entregado',
        'cancelled': 'Cancelado'
    };
    
    let text = `📋 *DETALLES DEL PEDIDO*\n\n`;
    text += `🆔 *Folio:* #${order.orderNumber || order.orderId.slice(-6)}\n`;
    text += `📊 *Estado:* ${statusEmoji[order.status] || ''} ${statusText[order.status] || order.status}\n`;
    text += `📅 *Fecha:* ${new Date(order.createdAt).toLocaleString('es-MX')}\n\n`;
    
    text += `🛍️ *Productos:*\n`;
    order.items.forEach((item, index) => {
        text += `${index + 1}. ${item.productName || 'Producto'}\n`;
        text += `   Cantidad: ${item.quantity}\n`;
        text += `   Precio unitario: $${item.unitPrice.toFixed(2)}\n`;
        text += `   Subtotal: $${item.subtotal.toFixed(2)}\n\n`;
    });
    
    text += `━━━━━━━━━━━━━━━━━━━━\n`;
    text += `💰 *TOTAL: $${order.total.toFixed(2)}*\n`;
    text += `━━━━━━━━━━━━━━━━━━━━\n\n`;
    
    if (order.customerInfo && order.customerInfo.name) {
        text += `👤 *Cliente:* ${order.customerInfo.name}\n`;
        if (order.customerInfo.address) {
            text += `📍 *Dirección:* ${order.customerInfo.address}\n`;
        }
    }
    
    return text;
}













