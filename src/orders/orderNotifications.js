/**
 * Módulo para notificaciones de cambios de estado de pedidos
 * Esta función es llamada automáticamente por updateOrderStatus cuando se cambia el estado
 */

import { logger } from '../utils/logger.js';

/**
 * Notifica al cliente sobre un cambio de estado de su pedido
 * Esta función es llamada automáticamente por updateOrderStatus
 * @param {Object} order - Objeto del pedido (con userWhatsAppId, orderNumber, etc.)
 * @param {string} status - Nuevo estado
 */
export async function notifyCustomerAboutStatusChange(order, status) {
    // Obtener cliente de WhatsApp global
    const client = global.whatsappClient || globalThis.whatsappClient;
    
    if (!client) {
        logger.warn('Cliente de WhatsApp no está disponible para notificar al cliente');
        return; // No fallar si el cliente no está disponible
    }
    
    // Obtener userWhatsAppId del pedido o del teléfono del cliente
    let customerWhatsAppId = null;
    
    if (order.userWhatsAppId) {
        // Si tiene userWhatsAppId, usarlo directamente
        const userId = order.userWhatsAppId.includes('@') ? order.userWhatsAppId.split('@')[0] : order.userWhatsAppId;
        customerWhatsAppId = `${userId}@c.us`;
    } else if (order.customerInfo && order.customerInfo.phone) {
        // Si no tiene userWhatsAppId pero tiene teléfono en customerInfo, construirlo
        let phone = String(order.customerInfo.phone).replace(/\D/g, '');
        
        // Normalizar teléfono
        if (phone.length === 10) {
            phone = '52' + phone;
        } else if (phone.length === 11 && phone.startsWith('1')) {
            phone = '52' + phone.substring(1);
        } else if (phone.length === 13 && phone.startsWith('521')) {
            phone = '52' + phone.substring(3);
        }
        
        if (phone.length >= 12) {
            customerWhatsAppId = `${phone}@c.us`;
        }
    }
    
    if (!customerWhatsAppId) {
        logger.warn('No se puede notificar al cliente: pedido sin userWhatsAppId ni teléfono válido', {
            orderId: order._id,
            hasUserWhatsAppId: !!order.userWhatsAppId,
            hasPhone: !!(order.customerInfo && order.customerInfo.phone)
        });
        return; // No fallar, solo loguear
    }
    
    const orderNumber = order.orderNumber || (order._id ? order._id.toString().slice(-6) : 'N/A');
    
    // Mensajes según el estado
    const statusMessages = {
        'processing': {
            customer: `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n    🔄 *TU PEDIDO ESTÁ EN PROCESO* 🔄\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n📋 *Pedido:* #${orderNumber}\n💰 *Total:* $${(order.total || 0).toFixed(2)}\n\n📦 *Estado:* Estamos preparando tu pedido.\n\n⏱️ *Próximos pasos:*\nTe contactaremos pronto para coordinar la entrega.\n\n💬 *Comandos útiles:*\n• "mis pedidos" - Ver estado de tus compras\n• "hola" - Volver al inicio\n\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n¡Gracias por tu paciencia! 🛍️`
        },
        'delivered': {
            customer: `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n    📦 *¡TU PEDIDO HA SIDO ENTREGADO!* 📦\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n🎉 *¡Gracias por tu compra!*\n\n📋 *Pedido:* #${orderNumber}\n💰 *Total:* $${(order.total || 0).toFixed(2)}\n\n✅ *Estado:* Entregado\n\n💬 Esperamos que disfrutes tu compra. Si tienes alguna pregunta o necesitas ayuda, no dudes en contactarnos.\n\n🔄 *¿Quieres hacer otra compra?*\n• "catálogo" - Ver productos\n• "hola" - Volver al inicio\n\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n¡Gracias por preferirnos! 🛍️✨`
        },
        'cancelled': {
            customer: `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n    ❌ *PEDIDO CANCELADO* ❌\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n📋 *Pedido:* #${orderNumber}\n💰 *Total:* $${(order.total || 0).toFixed(2)}\n\n⚠️ *Estado:* Cancelado\n\n💬 Si tienes alguna pregunta sobre esta cancelación, por favor contáctanos.\n\n🔄 *¿Te gustaría hacer otro pedido?*\n• "catálogo" - Ver productos\n• "hola" - Volver al inicio\n\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`
        },
        'confirmed': {
            customer: `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n    ✅ *¡PAGO EXITOSO!* ✅\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n🎉 *Tu pago ha sido confirmado*\n\n📋 *Pedido:* #${orderNumber}\n💰 *Total pagado:* $${(order.total || 0).toFixed(2)}\n\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n📦 *Estado de tu pedido:*\nLa tienda está preparando tu pedido.\n\n⏱️ *Próximos pasos:*\nTe contactaremos pronto para coordinar la entrega.\n\n💬 *Comandos útiles:*\n• "mis pedidos" - Ver estado de tus compras\n• "hola" - Volver al inicio\n\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n¡Gracias por tu compra! 🛍️`
        }
    };
    
    const messages = statusMessages[status];
    if (!messages) {
        logger.warn('No hay mensaje definido para el estado', { status, orderId: order._id });
        return; // No hay mensaje, no notificar
    }
    
    // Enviar mensaje al cliente usando WhatsApp Web
    try {
        await client.sendMessage(customerWhatsAppId, messages.customer);
        logger.info('✅ Cliente notificado sobre cambio de estado', {
            customerWhatsAppId,
            orderNumber,
            status
        });
    } catch (sendError) {
        logger.error('Error enviando notificación al cliente', {
            customerWhatsAppId,
            orderNumber,
            status,
            error: sendError.message
        });
        // No lanzar error, solo loguear - el estado ya se actualizó
    }
}

