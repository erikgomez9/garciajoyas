import { processMessage } from '../nlp/processor.js';
import { getUserSession, updateUserSession } from '../session/sessionManager.js';
import { getStoreCatalog, getAllStores, searchCatalog, advancedSearch } from '../catalog/catalogService.js';
import { getStoreById } from '../catalog/storeService.js';
import { getDatabaseConnection } from '../database/connection.js';
import { addToCart, getCart, clearCart, updateCartItemQuantity, removeFromCart } from '../orders/cartHandler.js';
import { getLastPendingOrder, getAllPendingOrders, savePaymentReceipt, confirmPayment, updateOrderStatus } from '../orders/orderService.js';
import { createOrderInBackend } from '../services/backendAPI.js';
import { getUserOrderHistory, getOrderById, formatOrderHistory, formatOrderDetails } from '../orders/orderHistory.js';
import { createStoreButtonsMenu, createCategoryListMenu, createProductListMenu, processButtonClick } from './buttonMenus.js';
import { formatCategoryMenu, formatProductMenu, formatProductDetails, formatStoreShowcase } from './interactiveMenus.js';
import { parseCustomerInfo, sanitizeText } from '../utils/validators.js';
import { sendProductImage } from '../utils/imageHandler.js';
import { logger } from '../utils/logger.js';
import { formatStoreTicket } from '../utils/ticketFormatter.js';
import { sendTextMessage as sendWhatsAppCloudMessage, isConfigured as isCloudAPIConfigured } from '../services/whatsappCloudAPI.js';
import {
    buildFriendlyStoresInfo,
    getStoreSelectedMessage,
    getNoStoresMessage,
    getNoStoreSelectedMessage,
    getEmptyCartMessage,
    getItemAddedMessage,
    getOrderConfirmationMessage,
    getOrderCompletedMessage,
    getUnrecognizedMessage,
    getOrderCancelledMessage,
    getInvalidCustomerInfoMessage,
    getCartClearedMessage,
    getNoOrdersMessage,
    getNoSearchResultsMessage,
    getItemRemovedMessage,
    getHelpMessage,
    getContinueShoppingMessage
} from '../utils/friendlyMessages.js';
import pkg from 'whatsapp-web.js';
const { MessageMedia } = pkg;
import { networkInterfaces } from 'os';
import fs from 'fs';
import path from 'path';

const PAYMENT_IMAGE_PATH = path.join(process.cwd(), 'assets', 'transferencia.png');
// Función para generar texto de pago con detalles del pedido
async function getPaymentText(order = null, orderNumber = null) {
    let paymentText = `💳 *INFORMACIÓN PARA PAGO*\n\n`;
    
    // Si tenemos el pedido completo, mostrar detalles
    if (order && order.items && order.items.length > 0) {
        // Obtener orderNumber de múltiples fuentes posibles
        let orderNum = orderNumber || order.displayOrderNumber || order.orderNumber;
        
        // Si orderNum es un número, formatearlo como string de 8 dígitos
        if (orderNum !== undefined && orderNum !== null) {
            if (typeof orderNum === 'number') {
                orderNum = orderNum.toString().padStart(8, '0');
            } else if (typeof orderNum === 'string' && /^\d+$/.test(orderNum)) {
                // Si es string numérico, formatearlo
                orderNum = orderNum.padStart(8, '0');
            }
        } else {
            // Fallback: usar últimos 6 dígitos del _id
            orderNum = order._id?.toString().slice(-6) || 'N/A';
        }
        
        paymentText += `📋 *PEDIDO #${orderNum}*\n\n`;
        
        // Calcular totales de menudeo y mayoreo
        let totalMenudeo = 0;
        let totalMayoreo = 0;
        const itemsWithPrices = [];
        
        // Obtener precios de mayoreo de los productos si no están en el pedido
        await getDatabaseConnection();
        const mongoose = (await import('mongoose')).default;
        const db = mongoose.connection.db;
        
        for (const item of order.items) {
            // El precio unitario guardado en el pedido es el que se usó (menudeo o mayoreo)
            const unitPrice = item.unitPrice || 0;
            const quantity = item.quantity || 1;
            const subtotal = item.subtotal || (unitPrice * quantity);
            
            // Intentar obtener precio de mayoreo del producto
            let wholesalePrice = 0;
            let menudeoPrice = unitPrice; // Asumir que el precio guardado es el que se usó
            
            if (item.productId) {
                try {
                    const product = await db.collection('jewelries').findOne({
                        _id: new mongoose.Types.ObjectId(item.productId)
                    });
                    
                    if (product) {
                        wholesalePrice = Number(product.wholesalePrice || product.precioMayoreo || product.mayoreo || 0);
                        // Si no hay precio de mayoreo, usar el mismo precio
                        if (wholesalePrice <= 0) {
                            wholesalePrice = unitPrice;
                        }
                        // El precio de menudeo es el individualPrice
                        menudeoPrice = Number(product.individualPrice || product.precio || product.price || unitPrice);
                    }
                } catch (error) {
                    logger.warn('Error obteniendo precio de mayoreo del producto', { productId: item.productId, error: error.message });
                    wholesalePrice = unitPrice;
                    menudeoPrice = unitPrice;
                }
            } else {
                // Si no hay productId, asumir que el precio guardado es menudeo
                menudeoPrice = unitPrice;
                wholesalePrice = unitPrice;
            }
            
            const subtotalMenudeo = menudeoPrice * quantity;
            const subtotalMayoreo = wholesalePrice * quantity;
            
            totalMenudeo += subtotalMenudeo;
            totalMayoreo += subtotalMayoreo;
            
            itemsWithPrices.push({
                name: item.productName || 'Producto',
                quantity,
                unitPrice,
                menudeoPrice,
                wholesalePrice,
                subtotal,
                subtotalMenudeo,
                subtotalMayoreo
            });
        }
        
        // Determinar si aplica mayoreo (total menudeo >= 500)
        const aplicaMayoreo = totalMenudeo >= 500;
        
        // Usar el total del pedido guardado como referencia (es el que se calculó al crear el pedido)
        const totalPedido = order.total || 0;
        
        // Mostrar productos
        paymentText += `🛍️ *Productos:*\n`;
        itemsWithPrices.forEach((item, index) => {
            const precioUsado = aplicaMayoreo ? item.wholesalePrice : item.menudeoPrice;
            const subtotalUsado = aplicaMayoreo ? item.subtotalMayoreo : item.subtotalMenudeo;
            const etiqueta = aplicaMayoreo && item.wholesalePrice !== item.menudeoPrice ? ' 🏷️' : '';
            
            paymentText += `${index + 1}. *${item.name}*\n`;
            paymentText += `   ${item.quantity}x $${precioUsado.toFixed(2)}${etiqueta} = $${subtotalUsado.toFixed(2)}\n\n`;
        });
        
        paymentText += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
        
        // Mostrar información de precios
        if (aplicaMayoreo) {
            paymentText += `🏷️ *Precios de Mayoreo Aplicados*\n`;
            paymentText += `   (Compra ≥ $500)\n\n`;
            if (totalMenudeo !== totalMayoreo && totalMayoreo > 0) {
                const ahorro = totalMenudeo - totalMayoreo;
                paymentText += `💰 Total Menudeo: $${totalMenudeo.toFixed(2)}\n`;
                paymentText += `🏷️ Total Mayoreo: $${totalMayoreo.toFixed(2)} ✅\n`;
                if (ahorro > 0) {
                    paymentText += `💵 Ahorro: $${ahorro.toFixed(2)}\n`;
                }
                paymentText += `\n`;
            }
        } else {
            paymentText += `💰 *Precios de Menudeo*\n\n`;
            const faltante = 500 - totalMenudeo;
            if (faltante > 0 && faltante < 500) {
                paymentText += `💡 Faltan $${faltante.toFixed(2)} para aplicar precios de mayoreo\n\n`;
            }
        }
        
        paymentText += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
        paymentText += `💰 *TOTAL A PAGAR: $${totalPedido.toFixed(2)}*\n`;
        paymentText += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
        
        paymentText += `📝 *Concepto:* Pedido #${orderNum}\n\n`;
    } else {
        // Si no hay pedido, mostrar información básica
        const orderInfo = orderNumber ? `Pedido #${orderNumber}` : 'Pedido';
        paymentText += `📝 *Concepto:* ${orderInfo}\n\n`;
    }
    
    paymentText += `🏦 *Datos bancarios:*\n`;
    paymentText += `• Banco: Banorte\n`;
    paymentText += `• CLABE: 4915663058960082\n`;
    paymentText += `• Nombre: Joyerias Gracia\n\n`;
    paymentText += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
    paymentText += `✅ *Después de pagar:*\n`;
    paymentText += `📸 Toma una foto del comprobante y envíala aquí mismo\n`;
    paymentText += `⏱️ Tu pedido será procesado en cuanto confirmemos el pago\n\n`;
    paymentText += `💬 Escribe "pago" en cualquier momento para ver esta información de nuevo.`;
    
    return paymentText;
}

// Función legacy - ahora usa buildFriendlyStoresInfo
function buildStoresInfo(stores) {
    return buildFriendlyStoresInfo(stores);
}

// Obtener IP local para catálogo web
function getLocalIP() {
    const interfaces = networkInterfaces();
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                return iface.address;
            }
        }
    }
    return 'localhost';
}

// Obtener URL de ngrok si está disponible
async function getNgrokUrl() {
    try {
        // Usar http.get de Node.js en lugar de fetch para compatibilidad
        const http = await import('http');
        return new Promise((resolve) => {
            const req = http.get('http://localhost:4040/api/tunnels', (res) => {
                let data = '';
                res.on('data', (chunk) => { data += chunk; });
                res.on('end', () => {
                    try {
                        const json = JSON.parse(data);
                        if (json.tunnels && json.tunnels.length > 0) {
                            // Preferir HTTPS sobre HTTP
                            const httpsTunnel = json.tunnels.find(t => t.proto === 'https');
                            if (httpsTunnel) {
                                resolve(httpsTunnel.public_url);
                                return;
                            }
                            // Si no hay HTTPS, usar el primero disponible
                            resolve(json.tunnels[0].public_url);
                            return;
                        }
                        resolve(null);
                    } catch (e) {
                        resolve(null);
                    }
                });
            });
            req.on('error', () => resolve(null));
            req.setTimeout(1000, () => {
                req.destroy();
                resolve(null);
            });
        });
    } catch (error) {
        // ngrok no está corriendo o no está disponible
        return null;
    }
}

// Obtener URL base del catálogo (ngrok si está disponible, sino IP local)
const CATALOG_PORT = process.env.CATALOG_PORT || process.env.PORT || 3001;
let CATALOG_BASE_URL = `http://${getLocalIP()}:${CATALOG_PORT}`;

// Intentar obtener URL de ngrok al inicio y cada 30 segundos
async function updateCatalogUrl() {
    try {
        const ngrokUrl = await getNgrokUrl();
        if (ngrokUrl) {
            CATALOG_BASE_URL = ngrokUrl;
            console.log(`🌐 URL de catálogo actualizada a ngrok: ${CATALOG_BASE_URL}`);
        } else {
            const localIP = getLocalIP();
            CATALOG_BASE_URL = `http://${localIP}:${CATALOG_PORT}`;
        }
    } catch (error) {
        // Ignorar errores silenciosamente
    }
}

// Actualizar URL al inicio
updateCatalogUrl();

// Actualizar cada 30 segundos por si ngrok se inicia después
setInterval(updateCatalogUrl, 30000);

async function sendPaymentInfo(message, client, from, orderNumber = null, orderId = null) {
    try {
        const userId = from.split('@')[0];
        logger.info('Enviando información de pago', { userId, orderNumber, orderId });
        
        // Si no se especificó un pedido, verificar si hay múltiples pedidos pendientes
        if (!orderNumber && !orderId) {
            const normalizedUserId = userId.includes('@') ? userId.split('@')[0] : userId;
            const pendingOrders = await getAllPendingOrders(normalizedUserId);
            
            logger.info('Verificando pedidos pendientes para selección', { userId, pendingCount: pendingOrders.length });
            
            // Si hay más de un pedido pendiente, mostrar lista para que elija
            if (pendingOrders.length > 1) {
                let listText = `💳 *Tienes ${pendingOrders.length} pedidos pendientes*\n\n`;
                listText += `📋 *Selecciona el pedido que deseas pagar:*\n\n`;
                
                pendingOrders.forEach((order, index) => {
                    // Obtener orderId de forma segura (_id de MongoDB)
                    const orderIdStr = order._id ? (typeof order._id === 'string' ? order._id : order._id.toString()) : null;
                    
                    // Obtener orderNumber formateado (ya viene formateado de getAllPendingOrders)
                    let orderNum = order.displayOrderNumber || order.orderNumber;
                    if (!orderNum || orderNum === 'N/A') {
                        orderNum = orderIdStr ? orderIdStr.slice(-6) : 'N/A';
                    }
                    
                    // Asegurar que orderNum esté formateado como string
                    if (typeof orderNum === 'number') {
                        orderNum = orderNum.toString().padStart(8, '0');
                    } else if (typeof orderNum === 'string' && /^\d+$/.test(orderNum) && orderNum.length < 8) {
                        orderNum = orderNum.padStart(8, '0');
                    }
                    
                    const date = order.createdAt ? new Date(order.createdAt).toLocaleDateString('es-MX', {
                        month: 'short',
                        day: 'numeric'
                    }) : '';
                    listText += `${index + 1}. *Pedido #${orderNum}*\n`;
                    listText += `   💰 Total: $${(order.total || 0).toFixed(2)}\n`;
                    listText += `   📅 Fecha: ${date}\n\n`;
                });
                
                // Obtener orderId del primer pedido para el ejemplo
                const firstOrderId = pendingOrders[0]._id ? (typeof pendingOrders[0]._id === 'string' ? pendingOrders[0]._id : pendingOrders[0]._id.toString()) : null;
                const firstOrderNum = pendingOrders[0].orderNumber || (firstOrderId ? firstOrderId.slice(-6) : 'X');
                
                listText += `💡 *Escribe el número del pedido que deseas pagar*\n`;
                listText += `Ejemplo: "pagar pedido ${firstOrderNum}"\n\n`;
                listText += `O escribe el número de la lista (1, 2, 3, etc.)`;
                
                await message.reply(listText);
                
                // Guardar los pedidos pendientes en la sesión para referencia
                await updateUserSession(userId, {
                    conversationState: 'selecting_order_to_pay',
                    pendingOrdersForPayment: pendingOrders.map(o => {
                        const oId = o._id ? (typeof o._id === 'string' ? o._id : o._id.toString()) : null;
                        return {
                            orderId: oId,
                            orderNumber: o.displayOrderNumber || o.orderNumber,
                            displayOrderNumber: o.displayOrderNumber || o.orderNumber
                        };
                    }).filter(o => o.orderId !== null) // Filtrar pedidos sin ID válido
                });
                
                return; // No enviar datos de pago aún, esperar selección
            } else if (pendingOrders.length === 1) {
                // Solo hay un pedido, usar ese
                const singleOrder = pendingOrders[0];
                const singleOrderId = singleOrder._id ? (typeof singleOrder._id === 'string' ? singleOrder._id : singleOrder._id.toString()) : null;
                
                // Obtener orderNumber formateado (ya viene formateado de getAllPendingOrders)
                orderNumber = singleOrder.displayOrderNumber || singleOrder.orderNumber;
                if (!orderNumber || orderNumber === 'N/A') {
                    orderNumber = singleOrderId ? singleOrderId.slice(-6) : null;
                }
                
                // Asegurar que orderNumber esté formateado como string
                if (orderNumber && typeof orderNumber === 'number') {
                    orderNumber = orderNumber.toString().padStart(8, '0');
                } else if (orderNumber && typeof orderNumber === 'string' && /^\d+$/.test(orderNumber) && orderNumber.length < 8) {
                    orderNumber = orderNumber.padStart(8, '0');
                }
                
                orderId = singleOrderId;
                logger.info('Un solo pedido pendiente, usando automáticamente', { userId, orderNumber, orderId });
            }
        }
        
        // Obtener el pedido completo si tenemos orderId
        let order = null;
        if (orderId) {
            try {
                order = await getOrderById(orderId);
                logger.info('Pedido obtenido para mostrar en pago', { userId, orderId, hasOrder: !!order, orderNumber: order?.orderNumber });
            } catch (error) {
                logger.error('Error obteniendo pedido para pago', { userId, orderId, error: error.message });
            }
        }
        
        // Si tenemos orderId, guardarlo en la sesión para cuando envíe el comprobante
        if (orderId) {
            await updateUserSession(userId, {
                selectedOrderForPayment: orderId,
                conversationState: 'default'
            });
        }
        
        const paymentText = await getPaymentText(order, orderNumber);
        await message.reply(paymentText);
        
        // Intentar enviar imagen si existe
    try {
        if (fs.existsSync(PAYMENT_IMAGE_PATH)) {
            const media = MessageMedia.fromFilePath(PAYMENT_IMAGE_PATH);
                await client.sendMessage(from, media, { caption: '📸 Referencia de transferencia bancaria' });
                logger.info('Imagen de pago enviada exitosamente', { userId });
            } else {
                logger.debug('Imagen de pago no encontrada (opcional)', { userId, path: PAYMENT_IMAGE_PATH });
            }
        } catch (imgError) {
            logger.warn('No se pudo enviar imagen de transferencia', { userId, error: imgError.message });
            // No fallar si la imagen no se puede enviar, es opcional
        }
    } catch (error) {
        const userId = from.split('@')[0];
        logger.error('Error enviando información de pago', { userId, error: error.message, stack: error.stack });
        await message.reply('❌ Hubo un problema al enviar la información de pago. Por favor intenta de nuevo o escribe "pago" más tarde.');
    }
}

// Cache para productos (evita consultas repetidas)
const catalogCache = new Map();
const CACHE_DURATION = 5 * 60 * 1000; // 5 minutos
const MAX_CACHE_SIZE = 50; // Máximo 50 catálogos en cache

// Stores will be loaded from database
// IMPORTANTE: Cargar tiendas al inicio para que estén disponibles
let stores = [];
(async () => {
    try {
        stores = await getAllStores();
        logger.info('Tiendas cargadas al inicio', { count: stores.length });
    } catch (error) {
        logger.error('Error cargando tiendas al inicio', { error: error.message });
    }
})();

// Helper: Obtener catálogo con cache (optimizado)
async function getCatalogCached(storeId) {
    const cacheKey = `catalog_${storeId}`;
    const cached = catalogCache.get(cacheKey);
    
    if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
        console.log(`📦 Usando catálogo cacheado para ${storeId}`);
        return cached.data;
    }
    
    // Limpiar cache si está muy lleno
    if (catalogCache.size >= MAX_CACHE_SIZE) {
        // Eliminar entradas expiradas primero
        const now = Date.now();
        for (const [key, value] of catalogCache.entries()) {
            if (now - value.timestamp >= CACHE_DURATION) {
                catalogCache.delete(key);
            }
        }
        
        // Si aún está lleno, eliminar las más antiguas
        if (catalogCache.size >= MAX_CACHE_SIZE) {
            const entries = Array.from(catalogCache.entries())
                .sort((a, b) => a[1].timestamp - b[1].timestamp);
            const toRemove = catalogCache.size - MAX_CACHE_SIZE + 1;
            for (let i = 0; i < toRemove; i++) {
                catalogCache.delete(entries[i][0]);
            }
            console.log(`🧹 Limpiado cache de catálogos: ${toRemove} entradas eliminadas`);
        }
    }
    
    console.log(`📦 Cargando catálogo desde BD para ${storeId}`);
    const products = await getStoreCatalog(storeId, 200);
    catalogCache.set(cacheKey, { data: products, timestamp: Date.now() });
    return products;
}

// Limpiar cache expirado cada 10 minutos
setInterval(() => {
    const now = Date.now();
    let cleaned = 0;
    for (const [key, value] of catalogCache.entries()) {
        if (now - value.timestamp >= CACHE_DURATION) {
            catalogCache.delete(key);
            cleaned++;
        }
    }
    if (cleaned > 0) {
        console.log(`🧹 Limpiado cache de catálogos: ${cleaned} entradas expiradas`);
    }
}, 10 * 60 * 1000);

export async function handleMessage(message, client) {
    const userMessage = sanitizeText(message.body.toLowerCase().trim());
    const from = message.from;
    const userId = from.split('@')[0]; // Normalizado: sin @c.us
    
    logger.info(`Mensaje recibido`, { userId, from, message: userMessage, type: message.type });
    
    // ========================
    // 0. DETECTAR COMPROBANTES DE PAGO (IMÁGENES) - DEBE IR PRIMERO
    // ========================
    if (message.hasMedia) {
        logger.info('Media detectado', { userId, hasMedia: message.hasMedia, type: message.type });
        try {
            const media = await message.downloadMedia();
            logger.info('Media descargado', { userId, mimetype: media?.mimetype, hasData: !!media?.data });
            
            if (media && media.mimetype && (media.mimetype.startsWith('image/') || media.mimetype.startsWith('application/'))) {
                logger.info('Imagen detectada, buscando pedido pendiente', { userId, from: message.from });
                
                // Normalizar userId para la búsqueda (quitar @c.us si existe)
                const normalizedUserId = userId.includes('@') ? userId.split('@')[0] : userId;
                
                // Obtener sesión para ver si hay un pedido seleccionado para pago
                const session = await getUserSession(userId);
                let pendingOrder = null;
                
                // Si hay un pedido seleccionado en la sesión, usar ese
                if (session?.selectedOrderForPayment) {
                    try {
                        pendingOrder = await getOrderById(session.selectedOrderForPayment);
                        logger.info('Usando pedido seleccionado de la sesión', { 
                            userId, 
                            selectedOrderId: session.selectedOrderForPayment,
                            orderId: pendingOrder?._id,
                            orderNumber: pendingOrder?.orderNumber
                        });
                    } catch (error) {
                        logger.warn('Error obteniendo pedido de sesión, buscando último pendiente', { error: error.message });
                    }
                }
                
                // Si no hay pedido seleccionado, buscar el último pendiente
                if (!pendingOrder || pendingOrder.status !== 'pending') {
                    pendingOrder = await getLastPendingOrder(normalizedUserId);
                    logger.info('Resultado de búsqueda de pedido pendiente', { 
                        userId, 
                        normalizedUserId,
                        from: message.from,
                        hasPendingOrder: !!pendingOrder, 
                        orderId: pendingOrder?._id,
                        orderNumber: pendingOrder?.orderNumber
                    });
                }
                
                if (pendingOrder && pendingOrder.status === 'pending') {
                    // Obtener orderId de forma segura (puede venir como _id o orderId)
                    let orderIdForReceipt = null;
                    if (pendingOrder._id) {
                        orderIdForReceipt = typeof pendingOrder._id === 'string' ? pendingOrder._id : pendingOrder._id.toString();
                    } else if (pendingOrder.orderId) {
                        orderIdForReceipt = pendingOrder.orderId;
                    }
                    
                    if (!orderIdForReceipt) {
                        logger.error('No se pudo obtener orderId del pedido para comprobante', {
                            userId,
                            hasPendingOrder: !!pendingOrder,
                            pendingOrderKeys: pendingOrder ? Object.keys(pendingOrder) : [],
                            _id: pendingOrder?._id,
                            orderId: pendingOrder?.orderId
                        });
                        await message.reply('❌ Hubo un error al procesar tu comprobante. Por favor intenta de nuevo.');
                        return;
                    }
                    
                    logger.info('Comprobante de pago detectado', { 
                        userId, 
                        orderId: orderIdForReceipt, 
                        orderNumber: pendingOrder.orderNumber,
                        has_id: !!pendingOrder._id,
                        has_orderId: !!pendingOrder.orderId
                    });
                    
                    // Guardar comprobante en el pedido
                    const receiptData = {
                        mimetype: media.mimetype,
                        data: media.data,
                        filename: media.filename || `comprobante_${Date.now()}.jpg`
                    };
                    
                    const saved = await savePaymentReceipt(orderIdForReceipt, receiptData);
                    logger.info('Resultado de guardar comprobante', { userId, saved, orderId: orderIdForReceipt });
                    
                    if (saved) {
                        // Limpiar la selección de pedido de la sesión
                        await updateUserSession(userId, {
                            selectedOrderForPayment: null
                        });
                        
                        // Obtener número de pedido para el mensaje
                        const orderNumForMessage = pendingOrder.orderNumber || (orderIdForReceipt.length > 6 ? orderIdForReceipt.slice(-6) : orderIdForReceipt);
                        
                        // Confirmar al cliente
                        await message.reply(
                            `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                            `    ✅ *COMPROBANTE RECIBIDO* ✅\n` +
                            `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n` +
                            `📸 Hemos recibido tu comprobante de pago para el pedido #${orderNumForMessage}.\n\n` +
                            `⏱️ *Estado:* Estamos validando tu pago.\n\n` +
                            `📬 Te notificaremos en cuanto sea confirmado por la tienda.\n\n` +
                            `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n` +
                            `💬 Mientras tanto, puedes seguir comprando escribiendo "catálogo" o "hola".`
                        );
                        
                        // Notificar a la tienda
                        // Obtener storeId del pedido (puede venir como storeId o store)
                        let storeIdForNotification = pendingOrder.storeId;
                        
                        logger.info('Obteniendo storeId del pedido para notificación', {
                            userId,
                            orderId: orderIdForReceipt,
                            storeIdFromOrder: pendingOrder.storeId,
                            storeFromOrder: pendingOrder.store,
                            storeType: typeof pendingOrder.store,
                            storeConstructor: pendingOrder.store?.constructor?.name,
                            pendingOrderKeys: Object.keys(pendingOrder)
                        });
                        
                        if (!storeIdForNotification && pendingOrder.store) {
                            // Si no hay storeId, intentar obtenerlo de store (ObjectId o objeto poblado)
                            if (typeof pendingOrder.store === 'string') {
                                storeIdForNotification = pendingOrder.store;
                                logger.info('✅ storeId extraído de pendingOrder.store (string)');
                            } else if (pendingOrder.store._id) {
                                storeIdForNotification = typeof pendingOrder.store._id === 'string' 
                                    ? pendingOrder.store._id 
                                    : pendingOrder.store._id.toString();
                                logger.info('✅ storeId extraído de pendingOrder.store._id');
                            } else if (pendingOrder.store.toString && typeof pendingOrder.store.toString === 'function') {
                                storeIdForNotification = pendingOrder.store.toString();
                                logger.info('✅ storeId extraído de pendingOrder.store.toString()');
                            } else {
                                try {
                                    storeIdForNotification = String(pendingOrder.store);
                                    logger.info('✅ storeId extraído usando String(pendingOrder.store)');
                                } catch (e) {
                                    logger.warn('No se pudo extraer storeId de pendingOrder.store:', e.message);
                                }
                            }
                        }
                        
                        logger.info('Resultado de extracción de storeId', {
                            userId,
                            orderId: orderIdForReceipt,
                            storeIdForNotification,
                            hasStoreId: !!storeIdForNotification
                        });
                        
                        if (!storeIdForNotification) {
                            logger.error('No se pudo obtener storeId del pedido para notificación', {
                                userId,
                                orderId: orderIdForReceipt,
                                pendingOrderKeys: Object.keys(pendingOrder),
                                storeId: pendingOrder.storeId,
                                store: pendingOrder.store,
                                storeType: typeof pendingOrder.store,
                                storeConstructor: pendingOrder.store?.constructor?.name,
                                storeString: pendingOrder.store?.toString ? pendingOrder.store.toString() : 'N/A',
                                // Intentar obtener storeId directamente de la BD como último recurso
                                orderRaw: JSON.stringify(pendingOrder).substring(0, 500)
                            });
                            
                            // ÚLTIMO RECURSO: Intentar obtener el pedido directamente de la BD para verificar el store
                            try {
                                const { getDatabaseConnection } = await import('../database/connection.js');
                                const mongoose = (await import('mongoose')).default;
                                await getDatabaseConnection();
                                const db = mongoose.connection.db;
                                const rawOrder = await db.collection('orders').findOne({
                                    _id: new mongoose.Types.ObjectId(orderIdForReceipt)
                                });
                                
                                if (rawOrder) {
                                    logger.info('Pedido obtenido directamente de BD para verificar store:', {
                                        hasStore: !!rawOrder.store,
                                        store: rawOrder.store,
                                        storeType: typeof rawOrder.store,
                                        storeConstructor: rawOrder.store?.constructor?.name,
                                        hasStoreId: !!rawOrder.storeId,
                                        storeId: rawOrder.storeId,
                                        rawOrderKeys: Object.keys(rawOrder)
                                    });
                                    
                                    // Intentar extraer storeId del pedido raw
                                    let rawStoreId = null;
                                    if (rawOrder.storeId) {
                                        rawStoreId = typeof rawOrder.storeId === 'string' ? rawOrder.storeId : rawOrder.storeId.toString();
                                        logger.info('✅ storeId encontrado en rawOrder.storeId:', { rawStoreId });
                                    } else if (rawOrder.store) {
                                        // Intentar múltiples métodos para extraer el ObjectId
                                        try {
                                            if (typeof rawOrder.store === 'string') {
                                                rawStoreId = rawOrder.store;
                                                logger.info('✅ storeId extraído de rawOrder.store (string):', { rawStoreId });
                                            } else if (rawOrder.store.toString && typeof rawOrder.store.toString === 'function') {
                                                rawStoreId = rawOrder.store.toString();
                                                logger.info('✅ storeId extraído de rawOrder.store.toString():', { rawStoreId });
                                            } else if (rawOrder.store.toHexString && typeof rawOrder.store.toHexString === 'function') {
                                                rawStoreId = rawOrder.store.toHexString();
                                                logger.info('✅ storeId extraído de rawOrder.store.toHexString():', { rawStoreId });
                                            } else {
                                                rawStoreId = String(rawOrder.store);
                                                logger.info('✅ storeId extraído usando String(rawOrder.store):', { rawStoreId });
                                            }
                                        } catch (extractError) {
                                            logger.error('Error extrayendo storeId de rawOrder.store:', { error: extractError.message });
                                        }
                                    }
                                    
                                    if (rawStoreId) {
                                        logger.info('✅ storeId encontrado en pedido raw, usando para notificación:', { rawStoreId });
                                        storeIdForNotification = rawStoreId;
                                    } else {
                                        logger.error('❌ Tampoco se pudo extraer storeId del pedido raw. El pedido puede no tener tienda asignada.');
                                    }
                                } else {
                                    logger.error('❌ No se encontró el pedido en la BD con orderId:', { orderId: orderIdForReceipt });
                                }
                            } catch (rawError) {
                                logger.error('Error obteniendo pedido raw de BD:', { error: rawError.message, stack: rawError.stack });
                            }
                            
                            if (!storeIdForNotification) {
                                // Si aún no tenemos storeId, no podemos notificar a la tienda
                                logger.error('❌ No se pudo obtener storeId del pedido. El comprobante se guardó pero no se puede notificar a la tienda.', {
                                    userId,
                                    orderId: orderIdForReceipt
                                });
                                return;
                            }
                        }
                        
                        const store = await getStoreById(storeIdForNotification);
                        if (store && store.phone) {
                            try {
                                let storePhone = store.phone.replace(/\D/g, '');
                                if (storePhone.length === 10) {
                                    storePhone = '52' + storePhone;
                                } else if (storePhone.length === 11 && storePhone.startsWith('1')) {
                                    storePhone = '52' + storePhone.substring(1);
                    } else if (storePhone.length === 13 && storePhone.startsWith('521')) {
                        storePhone = '52' + storePhone.substring(3);
                                }
                                
                                if (storePhone && storePhone.length >= 12) {
                                    const storeWhatsAppId = `${storePhone}@c.us`;
                                    
                                    // Obtener información del cliente de múltiples fuentes posibles
                                    // Estructura nueva del backend: customer.name, customer.phone
                                    // Estructura antigua del bot: customerInfo.name, customerInfo.phone
                                    const customerName = pendingOrder.customer?.name 
                                        || pendingOrder.customerInfo?.name 
                                        || pendingOrder.customerInfo?._formattedText?.match(/Nombre[:\s]+([^\n]+)/i)?.[1] 
                                        || 'Cliente';
                                    const customerPhone = pendingOrder.customer?.phone 
                                        || pendingOrder.customerInfo?.phone 
                                        || pendingOrder.customerInfo?._formattedText?.match(/Teléfono[:\s]+([^\n]+)/i)?.[1] 
                                        || userId;
                                    
                                    const orderNumForStore = pendingOrder.orderNumber || (orderIdForReceipt.length > 6 ? orderIdForReceipt.slice(-6) : orderIdForReceipt);
                                    
                                    const notificationMessage = 
                                        `📸 *NUEVO COMPROBANTE DE PAGO*\n\n` +
                                        `🛒 *Pedido:* #${orderNumForStore}\n` +
                                        `👤 *Cliente:* ${customerName}\n` +
                                        `📱 *Teléfono:* ${customerPhone}\n` +
                                        `💰 *Total:* $${pendingOrder.total?.toFixed(2) || '0.00'}\n\n` +
                                        `📋 *Para confirmar el pago, responde:*\n` +
                                        `"confirmar pedido ${orderNumForStore}"\n\n` +
                                        `O revisa el comprobante en el sistema.`;
                                    
                                    // Intentar enviar con Cloud API primero, luego WhatsApp Web
                                    let sent = false;
                                    
                                    // Intentar con Cloud API primero
                                    if (isCloudAPIConfigured()) {
                                        try {
                                            await sendWhatsAppCloudMessage(storePhone, notificationMessage);
                                            // Nota: Cloud API no puede enviar imágenes directamente desde buffer
                                            // El comprobante ya se guardó en la BD, la tienda puede verlo en el dashboard
                                            logger.info('✅ Notificación de comprobante enviada a tienda (Cloud API)', {
                                                storeId: storeIdForNotification,
                                                storeName: store.name,
                                                storePhone,
                                                orderNumber: pendingOrder.orderNumber
                                            });
                                            sent = true;
                                        } catch (cloudError) {
                                            if (cloudError.isAccountLocked || cloudError.code === 131031) {
                                                logger.warn('⚠️ Cuenta de Meta bloqueada - Usando WhatsApp Web como respaldo para comprobante', {
                                                    error: cloudError.message
                                                });
                                            } else {
                                                logger.debug('Cloud API falló para comprobante, intentando WhatsApp Web...', {
                                                    error: cloudError.message
                                                });
                                            }
                                        }
                                    }
                                    
                                    // Fallback a WhatsApp Web
                                    if (!sent) {
                                        try {
                                            await client.sendMessage(storeWhatsAppId, notificationMessage);
                                            await client.sendMessage(storeWhatsAppId, media, {
                                                caption: `Comprobante - Pedido #${orderNumForStore}`
                                            });
                                            logger.info('✅ Notificación de comprobante enviada a tienda (WhatsApp Web)', {
                                                storeId: storeIdForNotification,
                                                storeName: store.name,
                                                storeWhatsAppId,
                                                orderNumber: pendingOrder.orderNumber
                                            });
                                            sent = true;
                                        } catch (sendError) {
                                            // Si falla, continuar - el comprobante ya se guardó
                                            logger.debug('No se pudo enviar notificación a tienda (continuando)', {
                                                storeId: storeIdForNotification,
                                                storeName: store.name,
                                                storeWhatsAppId,
                                                error: sendError.message
                                            });
                                        }
                                    }
                                } else {
                                    logger.warn('Número de teléfono de tienda inválido para notificación', {
                                        storeId: storeIdForNotification,
                                        storeName: store.name,
                                        originalPhone: store.phone,
                                        processedPhone: storePhone
                                    });
                                }
                            } catch (storeError) {
                                // Error al procesar - continuar sin interrumpir
                                logger.debug('Error procesando notificación a tienda (continuando)', {
                                    storeId: storeIdForNotification,
                                    storeName: store.name
                                });
                            }
                        } else {
                            logger.warn('Tienda no encontrada o sin teléfono para notificación', {
                                storeId: storeIdForNotification,
                                hasStore: !!store,
                                hasPhone: !!(store && store.phone),
                                pendingOrderStoreId: pendingOrder.storeId,
                                pendingOrderStore: pendingOrder.store
                            });
                        }
                        
                        // IMPORTANTE: Retornar aquí para no procesar más
                        return;
                    } else {
                        await message.reply('⚠️ Hubo un problema al guardar tu comprobante. Por favor intenta enviarlo de nuevo.');
                        return; // Retornar también en caso de error
                    }
                } else {
                    // No hay pedido pendiente, informar al cliente
                    logger.info('Imagen recibida sin pedido pendiente', { userId });
                    await message.reply(
                        `📸 *Imagen recibida*\n\n` +
                        `Si esta es un comprobante de pago, primero necesitas hacer un pedido.\n\n` +
                        `💡 *Pasos para pagar:*\n` +
                        `1. Haz un pedido escribiendo "comprar"\n` +
                        `2. Recibe los datos de transferencia\n` +
                        `3. Realiza el pago\n` +
                        `4. Envía la foto del comprobante aquí\n\n` +
                        `Escribe "hola" para comenzar.`
                    );
                    return; // Retornar para no procesar más
                }
            }
        } catch (mediaError) {
            logger.error('Error procesando media/comprobante', { userId, error: mediaError.message, stack: mediaError.stack });
            // NO retornar aquí, dejar que el flujo normal continúe si hay error
        }
    }
    
    // ========================
    // 0B. DETECTAR COMANDOS DE TIENDA (confirmar pago)
    // ========================
    // Normalizar número del remitente para comparar
    const senderPhoneNormalized = userId.replace(/\D/g, '');
    
    // Buscar si el número pertenece a una tienda
    let isStoreMessage = false;
    let storeFromMessage = null;
    
    if (stores.length === 0) {
        stores = await getAllStores();
    }
    
    for (const store of stores) {
        if (store.phone) {
            let storePhoneNormalized = store.phone.replace(/\D/g, '');
            // Normalizar a 10 dígitos (últimos 10)
            if (storePhoneNormalized.length > 10) {
                storePhoneNormalized = storePhoneNormalized.slice(-10);
            }
            if (senderPhoneNormalized.length > 10) {
                const senderLast10 = senderPhoneNormalized.slice(-10);
                if (senderLast10 === storePhoneNormalized) {
                    isStoreMessage = true;
                    storeFromMessage = store;
                    break;
                }
            } else if (senderPhoneNormalized === storePhoneNormalized) {
                isStoreMessage = true;
                storeFromMessage = store;
                break;
            }
        }
    }
    
    // Si es un mensaje de tienda, procesar comandos de confirmación
    if (isStoreMessage && storeFromMessage) {
        // Responder automáticamente a la tienda para activar la conversación
        // Esto es necesario para que WhatsApp Web pueda enviar notificaciones después
        try {
            const activationResponse = `✅ *Conversación activada*\n\n` +
                `Hola ${storeFromMessage.name}! 👋\n\n` +
                `Tu número está registrado y ahora puedes recibir notificaciones de pedidos y comprobantes de pago.\n\n` +
                `📋 *Comandos disponibles:*\n` +
                `• "confirmar pedido [número]" - Confirmar pago de un pedido\n\n` +
                `💡 Las notificaciones de nuevos pedidos llegarán automáticamente.`;
            
            await client.sendMessage(from, activationResponse);
            logger.info('✅ Conversación activada con tienda', {
                storeId: storeFromMessage.id,
                storeName: storeFromMessage.name,
                from
            });
        } catch (activationError) {
            logger.warn('No se pudo enviar mensaje de activación a tienda', {
                storeId: storeFromMessage.id,
                storeName: storeFromMessage.name,
                error: activationError.message
            });
        }
        
        const confirmPattern = /confirmar\s+pedido\s+(\d+)/i;
        const match = userMessage.match(confirmPattern);
        
        if (match) {
            const orderNumberOrId = match[1];
            logger.info('Comando de confirmación de pago detectado', {
                storeId: storeFromMessage.id,
                storeName: storeFromMessage.name,
                orderNumberOrId
            });
            
            try {
                await getDatabaseConnection();
                const mongoose = (await import('mongoose')).default;
                const db = mongoose.connection.db;
                
                // Buscar pedido por número o ID
                let order = null;
                const orderNumber = parseInt(orderNumberOrId);
                if (!isNaN(orderNumber)) {
                    order = await db.collection('orders').findOne({
                        $or: [
                            { orderNumber: orderNumber },
                            { _id: new mongoose.Types.ObjectId(orderNumberOrId) }
                        ],
                        storeId: new mongoose.Types.ObjectId(storeFromMessage.id),
                        status: 'pending'
                    });
                } else {
                    order = await db.collection('orders').findOne({
                        _id: new mongoose.Types.ObjectId(orderNumberOrId),
                        storeId: new mongoose.Types.ObjectId(storeFromMessage.id),
                        status: 'pending'
                    });
                }
                
                if (order) {
                    // Confirmar el pago
                    const confirmedOrder = await confirmPayment(order._id);
                    
                    if (confirmedOrder) {
                        // Notificar a la tienda
                        // El cliente ya fue notificado automáticamente por updateOrderStatus
                        await message.reply(
                            `✅ *Pago confirmado*\n\n` +
                            `🛒 Pedido #${confirmedOrder.orderNumber || order._id.toString().slice(-6)} confirmado exitosamente.\n\n` +
                            `👤 Cliente: ${confirmedOrder.customerInfo?.name || 'N/A'}\n` +
                            `💰 Total: $${confirmedOrder.total?.toFixed(2) || '0.00'}\n\n` +
                            `📋 El cliente ha sido notificado automáticamente.`
                        );
                        
                        logger.info('Pago confirmado exitosamente', {
                            orderId: order._id,
                            orderNumber: confirmedOrder.orderNumber,
                            storeId: storeFromMessage.id,
                            customerId: confirmedOrder.userWhatsAppId
                        });
                    } else {
                        await message.reply(`❌ Hubo un problema al confirmar el pago. Por favor intenta de nuevo.`);
                    }
                } else {
                    await message.reply(`❌ No se encontró un pedido pendiente con el número #${orderNumberOrId} para tu tienda.`);
                }
            } catch (error) {
                logger.error('Error confirmando pago', {
                    error: error.message,
                    storeId: storeFromMessage.id,
                    orderNumberOrId
                });
                await message.reply(`❌ Hubo un error al procesar la confirmación. Por favor intenta de nuevo.`);
            }
            
            return; // No procesar más, ya manejamos el comando
        }
    }
    
    if (message.selectedListRows) {
        logger.debug(`Click de botón detectado`, { selectedListRows: message.selectedListRows });
    }
    
    const session = await getUserSession(userId);
    
    // Log del estado actual para debugging
    logger.debug('Estado de sesión', { 
        userId, 
        conversationState: session.conversationState, 
        selectedStore: session.selectedStore,
        message: userMessage 
    });

    // ========================
    // 1. DETECTAR CLICKS DE BOTONES (por selectedListRows o por IDs en el mensaje)
    // ========================
    let selectedId = null;
    
    // Método 1: WhatsApp Web.js oficial
    if (message.selectedListRows && message.selectedListRows.length > 0) {
        selectedId = message.selectedListRows[0].id;
        console.log(`🔘 Click detectado (método 1): ${selectedId}`);
    }
    // Método 2: Si el mensaje contiene un ID de botón (fallback)
    else if (userMessage.startsWith('store_') || userMessage.startsWith('category_') || 
             userMessage.startsWith('product_') || userMessage.startsWith('add_') ||
             userMessage.startsWith('order_detail_') || userMessage.startsWith('pay_order_') ||
             userMessage.startsWith('edit_order_')) {
        selectedId = userMessage;
        console.log(`🔘 Click detectado (método 2): ${selectedId}`);
    }
    
    if (selectedId) {
        const buttonInfo = processButtonClick(selectedId);
        
        // CLICK EN TIENDA
        if (buttonInfo.type === 'store_selection') {
            const storeId = buttonInfo.storeId;
            const store = stores.find(s => s.id === storeId);
            
            // IMPORTANTE: Actualizar sesión con await
            await updateUserSession(userId, {
                selectedStore: storeId,
                storeName: store.name,
                conversationState: 'store_selected'
            });

            // Calentamos cache para respuestas rápidas posteriores
            await getCatalogCached(storeId, 200);

            // Obtener URL actualizada (puede ser ngrok si está disponible)
            let currentCatalogUrl = CATALOG_BASE_URL;
            try {
                const ngrokUrl = await getNgrokUrl();
                if (ngrokUrl) {
                    currentCatalogUrl = ngrokUrl;
                    CATALOG_BASE_URL = ngrokUrl; // Actualizar para próximos usos
                    console.log(`🌐 Usando URL de ngrok: ${ngrokUrl}`);
                }
            } catch (e) {
                // Usar URL actual si falla
            }
            
            const catalogUrl = `${currentCatalogUrl}/catalog/${storeId}`;
            const storeSummary = getStoreSelectedMessage(store.name, catalogUrl);
            await message.reply(storeSummary);
            return;
        }
        
        // CLICK EN CATEGORÍA
        if (buttonInfo.type === 'category_selection') {
            const products = await getCatalogCached(session.selectedStore, 200);
            const categoryName = buttonInfo.categoryId;
            const categoryProducts = products.filter(p => (p.category || 'Otros') === categoryName);
            
            await updateUserSession(userId, {
                conversationState: 'browsing_products',
                currentProductsMap: categoryProducts.reduce((acc, p) => { acc[p._id.toString()] = p; return acc; }, {}),
                currentCategory: categoryName
            });
            
            // Mostrar encabezado de categoría
            await message.reply(`📦 *${categoryName}* en ${session.storeName}\n\n👇 Aquí están nuestras joyas:\n`);
            
            // Mostrar lista clickeable de productos
            await createProductListMenu(categoryProducts, categoryName, session.storeName, message);
            
            // Mensaje rápido sin imágenes (OPTIMIZADO para velocidad)
            let productList = `🎁 *${categoryProducts.length} productos en ${categoryName}*\n\n`;
            categoryProducts.slice(0, 5).forEach((p, i) => {
                const name = p.name || 'Producto';
                const price = p.individualPrice || p.price || 'N/A';
                productList += `${i + 1}. ${name} - $${price}\n`;
            });
            if (categoryProducts.length > 5) {
                productList += `\n... y ${categoryProducts.length - 5} más\n`;
            }
            productList += `\n📱 Ver todos en el catálogo web arriba ⬆️`;
            
            await message.reply(productList);
            return;
        }
        
        // CLICK EN PRODUCTO
        if (buttonInfo.type === 'product_selection') {
            const product = session.currentProductsMap?.[buttonInfo.productId];
            if (product) {
                // Enviar imagen del producto si está disponible
                const imageSent = await sendProductImage(message, client, product);
                
                const details = formatProductDetails(product, 1, session.storeName);
                await message.reply(`${details.text}`);
                
                // Mostrar opciones de cantidad para agregar al carrito
                const price = product.individualPrice || product.precio || product.price || 0;
                const sections = [{
                    title: "Selecciona cantidad",
                    rows: [
                        { id: `add_1_${product._id}`, title: "➕ Agregar 1", description: `$${price.toFixed(2)}` },
                        { id: `add_2_${product._id}`, title: "➕ Agregar 2", description: `$${(price * 2).toFixed(2)}` },
                        { id: `add_3_${product._id}`, title: "➕ Agregar 3", description: `$${(price * 3).toFixed(2)}` },
                        { id: `add_5_${product._id}`, title: "➕ Agregar 5", description: `$${(price * 5).toFixed(2)}` }
                    ]
                }];
                
                try {
                    await client.sendMessage(from, "", {
                        sections: sections,
                        title: "Cantidad",
                        footer: "Elige cuántos agregar"
                    });
                } catch (error) {
                    logger.warn('Error mostrando opciones de cantidad', { error: error.message });
                }
                
                await updateUserSession(userId, { currentProduct: product });
                return;
            }
        }
        
        // CLICK AGREGAR AL CARRITO
        if (buttonInfo.type === 'add_to_cart') {
            const result = await addToCart(userId, buttonInfo.productId, buttonInfo.quantity);
            if (result.success) {
                const cart = await getCart(userId);
                const total = cart.reduce((sum, item) => sum + (item.subtotal || 0), 0);
                const productName = result.cart?.find(item => item.productId === buttonInfo.productId)?.productName || 'Producto';
                await message.reply(getItemAddedMessage(productName, buttonInfo.quantity, total));
            } else {
                await message.reply(result.message);
            }
            return;
        }

        // CLICK EN ACCIONES DEL CARRITO
        if (buttonInfo.type === 'edit_cart') {
            await message.reply('🛍️ Abriendo catálogo para que edites tu carrito. Usa "catálogo" para ver categorías o "carrito" para revisar de nuevo.');
            return;
        }

        if (buttonInfo.type === 'clear_cart') {
            const cart = await getCart(userId);
            if (!cart || cart.length === 0) {
                await message.reply('🛒 Tu carrito ya está vacío.');
                return;
            }
            const result = await clearCart(userId);
            await message.reply(`🗑️ ${result.message}\n\n👉 Escribe "catálogo" para volver a ver productos o "tiendas" para cambiar de tienda.`);
            return;
        }

        if (buttonInfo.type === 'finalize_order') {
            const cart = await getCart(userId);
            if (!cart || cart.length === 0) {
                await message.reply(getEmptyCartMessage());
                return;
            }
            const total = cart.reduce((sum, item) => sum + (item.subtotal || 0), 0);
            await updateUserSession(userId, { conversationState: 'collecting_customer_info' });
            await message.reply(
                `✅ *CONFIRMACIÓN DE PEDIDO*\n\n📋 *Resumen:*\n${cart.map(item => `• ${item.productName || item.name} x${item.quantity}`).join('\n')}\n\n💰 *Total: $${total.toFixed(2)}*\n\n👉 Por favor, comparte:\n• Nombre completo\n• Dirección de entrega y referencia de ubicación\n• Teléfono de contacto\n\nCuando lo envíes, te compartiré los datos para la transferencia.\n\nO escribe "cancelar" para volver.`
            );
            return;
        }
        
        // CLICK EN DETALLES DE PEDIDO
        if (buttonInfo.type === 'order_details') {
            const orderId = buttonInfo.orderId;
            const orderNumber = buttonInfo.orderNumber;
            
            logger.info('Click en detalles de pedido (botón)', { userId, orderId, orderNumber });
            
            // Obtener SOLO los pedidos del usuario
            const userOrders = await getUserOrderHistory(userId, 50);
            
            // Buscar el pedido SOLO en la lista del usuario
            let order = null;
            if (orderNumber) {
                order = userOrders.find(o => o.orderNumber === orderNumber);
                logger.info('Búsqueda por número en historial del usuario', { userId, orderNumber, found: !!order });
            }
            
            // Si no se encontró por número y hay orderId, buscar por ID en la lista del usuario
            if (!order && orderId) {
                order = userOrders.find(o => o.orderId === orderId || o.orderId.endsWith(orderId));
                logger.info('Búsqueda por ID en historial del usuario', { userId, orderId, found: !!order });
            }
            
            if (order) {
                logger.info('Pedido encontrado, mostrando detalles', { userId, orderNumber: order.orderNumber, orderId: order.orderId });
                const formatted = formatOrderDetails(order);
                await message.reply(formatted);
            } else {
                logger.warn('Pedido no encontrado en historial del usuario (botón)', { userId, orderId, orderNumber });
                await message.reply(`❌ No se encontró el pedido en tu historial.\n\n💡 Escribe "mis pedidos" para ver tus pedidos disponibles.`);
            }
            return;
        }
        
        // CLICK EN PAGAR PEDIDO
        if (buttonInfo.type === 'pay_order') {
            const order = await getOrderById(buttonInfo.orderId);
            if (order && order.status === 'pending') {
                // getOrderById retorna objeto formateado con orderId (string), no _id
                const orderNumber = order.orderNumber || (order.orderId ? order.orderId.slice(-6) : 'N/A');
                await updateUserSession(userId, { 
                    conversationState: 'default',
                    selectedOrderForPayment: order.orderId
                });
                await sendPaymentInfo(message, client, from, orderNumber, order.orderId);
            } else {
                await message.reply('❌ No se encontró un pedido pendiente para pagar.');
            }
            return;
        }
        
        // CLICK EN EDITAR PEDIDO
        if (buttonInfo.type === 'edit_order') {
            await updateUserSession(userId, { conversationState: 'default' });
            await message.reply(
                `✏️ *EDITAR PEDIDO*\n\n` +
                `Para modificar tu pedido, puedes crear uno nuevo con los cambios que necesites.\n\n` +
                `💡 Escribe "hola" para volver al inicio y hacer un nuevo pedido.\n\n` +
                `📋 O escribe "mis pedidos" para ver el estado de tus pedidos actuales.`
            );
            return;
        }
        
        return;
    }

    // ========================
    // 8.4. MANEJAR SELECCIÓN DE PEDIDO PARA PAGAR (MÚLTIPLES PEDIDOS PENDIENTES)
    // ========================
    if (session.conversationState === 'selecting_order_to_pay') {
        logger.info('Procesando selección de pedido para pagar', { userId, userMessage, conversationState: session.conversationState });
        
        const normalizedMsg = userMessage.trim().toLowerCase();
        const pendingOrders = session.pendingOrdersForPayment || [];
        
        // Permitir salir del estado con comandos comunes
        const exitCommands = ['hola', 'inicio', 'menu', 'menú', 'volver', 'regresar', 'cancelar', 'salir', 'tiendas', 'mis pedidos', 'pedidos'];
        if (exitCommands.some(cmd => normalizedMsg.includes(cmd))) {
            logger.info('Usuario saliendo del estado selecting_order_to_pay', { userId, command: normalizedMsg });
            await updateUserSession(userId, { 
                conversationState: 'default',
                pendingOrdersForPayment: null
            });
            // Actualizar la sesión local para que el resto del código use el estado correcto
            session.conversationState = 'default';
            session.pendingOrdersForPayment = null;
            // Salir del bloque para que el flujo normal procese el comando
            // No hacer return, dejar que el código continúe fuera del bloque if
        } else {
            // Detectar si el usuario escribió un número de pedido específico
            const orderNumberMatch = normalizedMsg.match(/(?:pedido\s*)?#?(\d+)/i);
            const orderNumberFromText = orderNumberMatch ? parseInt(orderNumberMatch[1], 10) : null;
            
            // Detectar si escribió un número de la lista (1, 2, 3, etc.)
            const isPureNumber = /^\d+$/.test(normalizedMsg);
            const listIndex = isPureNumber ? parseInt(normalizedMsg, 10) - 1 : null;
            
            let selectedOrder = null;
            
            // Buscar por número de lista (1, 2, 3, etc.)
            if (listIndex !== null && listIndex >= 0 && listIndex < pendingOrders.length) {
                const selectedOrderInfo = pendingOrders[listIndex];
                if (!selectedOrderInfo || !selectedOrderInfo.orderId) {
                    logger.warn('OrderInfo inválido en índice de lista', { userId, listIndex, selectedOrderInfo });
                } else {
                    try {
                        selectedOrder = await getOrderById(selectedOrderInfo.orderId);
                        if (selectedOrder) {
                            logger.info('Pedido seleccionado por índice de lista', { 
                                userId, 
                                listIndex, 
                                orderId: selectedOrderInfo.orderId, 
                                orderNumber: selectedOrder.orderNumber,
                                has_id: !!selectedOrder._id
                            });
                        } else {
                            logger.warn('Pedido no encontrado por índice', { userId, listIndex, orderId: selectedOrderInfo.orderId });
                        }
                    } catch (error) {
                        logger.error('Error obteniendo pedido por índice', { userId, listIndex, orderId: selectedOrderInfo.orderId, error: error.message, stack: error.stack });
                    }
                }
            }
            
            // Si no se encontró por índice, buscar por número de pedido
            if (!selectedOrder && orderNumberFromText) {
            for (const orderInfo of pendingOrders) {
                try {
                    if (!orderInfo || !orderInfo.orderId) {
                        logger.warn('OrderInfo inválido en pendingOrders', { userId, orderInfo });
                        continue;
                    }
                    
                    const order = await getOrderById(orderInfo.orderId);
                    if (!order) {
                        logger.warn('Pedido no encontrado por ID', { userId, orderId: orderInfo.orderId });
                        continue;
                    }
                    
                    // Verificar si el orderNumber coincide
                    if (order.orderNumber === orderNumberFromText) {
                        selectedOrder = order;
                        // Obtener orderId de forma segura para el log
                        let orderIdForLog = null;
                        if (order._id) {
                            orderIdForLog = typeof order._id === 'string' ? order._id : order._id.toString();
                        } else if (order.orderId) {
                            orderIdForLog = order.orderId;
                        }
                        logger.info('Pedido seleccionado por número', { 
                            userId, 
                            orderNumberFromText, 
                            orderId: orderIdForLog,
                            orderNumber: order.orderNumber,
                            hasOrderId: !!order.orderId,
                            has_id: !!order._id
                        });
                        break;
                    }
                } catch (error) {
                    logger.warn('Error verificando pedido', { userId, orderId: orderInfo?.orderId, error: error.message, stack: error.stack });
                }
            }
            }
            
            if (selectedOrder && selectedOrder.status === 'pending') {
                // Validar que el pedido tenga _id o orderId de forma segura
                // El objeto puede venir de getUserOrderHistory (tiene orderId) o de getOrderById (tiene orderId también)
                let orderId = null;
                
                logger.info('Procesando pedido seleccionado', {
                    userId,
                    hasSelectedOrder: !!selectedOrder,
                    selectedOrderKeys: selectedOrder ? Object.keys(selectedOrder) : [],
                    has_id: !!selectedOrder._id,
                    has_orderId: !!selectedOrder.orderId,
                    _id: selectedOrder?._id,
                    orderId_value: selectedOrder?.orderId,
                    orderNumber: selectedOrder?.orderNumber
                });
                
                // Primero intentar con _id (objeto crudo de MongoDB)
                if (selectedOrder._id) {
                    if (typeof selectedOrder._id === 'string') {
                        orderId = selectedOrder._id;
                    } else if (selectedOrder._id.toString) {
                        orderId = selectedOrder._id.toString();
                    }
                    logger.info('orderId obtenido de _id', { userId, orderId });
                }
                
                // Si no tiene _id, usar orderId (objeto formateado de getOrderById)
                if (!orderId) {
                    // Intentar obtener orderId de diferentes formas
                    if (selectedOrder.orderId) {
                        orderId = selectedOrder.orderId;
                        logger.info('orderId obtenido de orderId property', { userId, orderId, orderIdType: typeof orderId });
                    } else if (selectedOrder['orderId']) {
                        orderId = selectedOrder['orderId'];
                        logger.info('orderId obtenido usando bracket notation', { userId, orderId });
                    } else {
                        // Intentar acceder directamente a las propiedades
                        const keys = Object.keys(selectedOrder || {});
                        logger.warn('orderId no encontrado directamente, verificando keys', { 
                            userId, 
                            keys, 
                            hasOrderIdKey: keys.includes('orderId'),
                            orderIdValue: selectedOrder?.orderId,
                            selectedOrderString: JSON.stringify(selectedOrder).substring(0, 200)
                        });
                    }
                }
                
                if (!orderId) {
                    logger.error('Pedido seleccionado no tiene _id ni orderId válido', { 
                        userId, 
                        hasSelectedOrder: !!selectedOrder,
                        selectedOrderKeys: selectedOrder ? Object.keys(selectedOrder) : [],
                        _id: selectedOrder?._id,
                        orderId: selectedOrder?.orderId,
                        orderIdBracket: selectedOrder?.['orderId'],
                        _idType: typeof selectedOrder?._id,
                        orderIdType: typeof selectedOrder?.orderId,
                        selectedOrderSample: selectedOrder ? JSON.stringify(selectedOrder).substring(0, 500) : 'null'
                    });
                    await message.reply(
                        `❌ Hubo un error al procesar el pedido seleccionado.\n\n` +
                        `💡 Por favor intenta de nuevo o escribe "mis pedidos" para ver tus pedidos.`
                    );
                    return;
                }
                
                // Obtener orderNumber formateado del pedido seleccionado
                let orderNumber = selectedOrder.displayOrderNumber || selectedOrder.orderNumber;
                if (!orderNumber || orderNumber === 'N/A') {
                    orderNumber = orderId.length > 6 ? orderId.slice(-6) : orderId;
                }
                
                // Asegurar que orderNumber esté formateado como string
                if (orderNumber && typeof orderNumber === 'number') {
                    orderNumber = orderNumber.toString().padStart(8, '0');
                } else if (orderNumber && typeof orderNumber === 'string' && /^\d+$/.test(orderNumber) && orderNumber.length < 8) {
                    orderNumber = orderNumber.padStart(8, '0');
                }
                
                logger.info('Enviando información de pago', { userId, orderNumber, orderId, hasDisplayOrderNumber: !!selectedOrder.displayOrderNumber });
                
                await updateUserSession(userId, { 
                    conversationState: 'default',
                    selectedOrderForPayment: orderId
                });
                await sendPaymentInfo(message, client, from, orderNumber, orderId);
                return;
        } else {
            // Si no se encontró un pedido válido, mostrar mensaje de error
            await message.reply(
                `❌ No se encontró el pedido seleccionado.\n\n` +
                `💡 *Opciones:*\n` +
                `• Escribe el número del pedido (ej: "pagar pedido ${pendingOrders[0]?.orderNumber || 'X'}")\n` +
                `• O el número de la lista (1, 2, 3, etc.)\n\n` +
                `🔄 *Para salir:* Escribe "hola", "tiendas" o "mis pedidos"`
            );
            return;
        }
        }
    }

    // ========================
    // 8.5. MANEJAR DECISIÓN POST-PEDIDO (PAGAR O EDITAR) - DEBE IR ANTES DEL MENÚ NUMÉRICO
    // ========================
    if (session.conversationState === 'pending_payment_choice') {
        logger.info('Procesando decisión de pago/editar', { userId, userMessage, conversationState: session.conversationState });
        
        const normalizedMsg = userMessage.trim();
        const isPureNumber = /^\d+$/.test(normalizedMsg);
        
        // Manejar números: 1 = pagar, 2 = editar
        if (isPureNumber) {
            const option = parseInt(normalizedMsg, 10);
            logger.info('Opción numérica detectada', { userId, option });
            
            if (option === 1) {
                // Cliente eligió pagar por número
                logger.info('Cliente eligió pagar (número 1)', { userId, orderNumber: session.lastOrderNumber });
                const orderNumber = session.lastOrderNumber || null;
                await updateUserSession(userId, { conversationState: 'default' });
                await sendPaymentInfo(message, client, from, orderNumber);
                return;
            } else if (option === 2) {
                // Cliente eligió editar por número
                logger.info('Cliente eligió editar (número 2)', { userId });
                await updateUserSession(userId, { conversationState: 'default' });
                await message.reply(
                    `✏️ *EDITAR PEDIDO*\n\n` +
                    `Para modificar tu pedido, puedes crear uno nuevo con los cambios que necesites.\n\n` +
                    `💡 Escribe "hola" para volver al inicio y hacer un nuevo pedido.\n\n` +
                    `📋 O escribe "mis pedidos" para ver el estado de tus pedidos actuales.`
                );
                return;
            }
        }
        
        // Manejar texto - detección mejorada y precisa
        const wantsToPay = normalizedMsg === 'pagar' || 
                          normalizedMsg === 'pago' || 
                          normalizedMsg.startsWith('pagar') ||
                          normalizedMsg.includes('pagar ahora') ||
                          normalizedMsg.includes('quiero pagar') ||
                          normalizedMsg.includes('datos de pago') ||
                          normalizedMsg.includes('transferencia');
        
        const wantsToEdit = normalizedMsg === 'editar' || 
                           normalizedMsg === 'modificar' ||
                           normalizedMsg === 'cambiar' ||
                           normalizedMsg === 'corregir' ||
                           normalizedMsg.startsWith('editar') ||
                           normalizedMsg.startsWith('modificar');
        
        logger.info('Resultado de detección de texto', { userId, wantsToPay, wantsToEdit, normalizedMsg });
        
        if (wantsToPay) {
            // Cliente quiere pagar - enviar datos de transferencia
            logger.info('Cliente eligió pagar (texto)', { userId, orderNumber: session.lastOrderNumber });
            const orderNumber = session.lastOrderNumber || null;
            await updateUserSession(userId, { conversationState: 'default' });
            await sendPaymentInfo(message, client, from, orderNumber);
            return;
        } else if (wantsToEdit) {
            // Cliente quiere editar
            logger.info('Cliente eligió editar (texto)', { userId });
            await updateUserSession(userId, { conversationState: 'default' });
            await message.reply(
                `✏️ *EDITAR PEDIDO*\n\n` +
                `Para modificar tu pedido, puedes crear uno nuevo con los cambios que necesites.\n\n` +
                `💡 Escribe "hola" para volver al inicio y hacer un nuevo pedido.\n\n` +
                `📋 O escribe "mis pedidos" para ver el estado de tus pedidos actuales.`
            );
            return;
        } else {
            // Si no es claro, recordar las opciones
            logger.warn('Opción no reconocida en pending_payment_choice', { userId, userMessage, normalizedMsg });
            await message.reply(
                `💡 Por favor elige una opción:\n\n` +
                `💳 Escribe "pagar" o "1" para recibir los datos de transferencia\n` +
                `✏️ Escribe "editar" o "2" para modificar tu pedido\n\n` +
                `O escribe "hola" para volver al inicio.`
            );
            return;
        }
    }

    // ========================
    // 0. COMANDOS RÁPIDOS POR NÚMERO (MENÚ GENERAL)
    // ========================
    const isPureNumber = /^\d+$/.test(userMessage.trim());
    
    // NOTA:
    // - En estado 'selecting_store' los números se usan para elegir tienda (se maneja más abajo)
    // - En estado 'collecting_customer_info' los números forman parte de la dirección/teléfono
    // - En estado 'pending_payment_choice' los números se manejan arriba (1=pagar, 2=editar)
    const canUseNumericMenu =
        isPureNumber &&
        session.conversationState !== 'selecting_store' &&
        session.conversationState !== 'collecting_customer_info' &&
        session.conversationState !== 'pending_payment_choice';
    
    if (canUseNumericMenu) {
        const option = parseInt(userMessage.trim(), 10);
        logger.info('Comando numérico recibido', { userId, option, optionType: typeof option, rawMessage: userMessage, state: session.conversationState });
        
        // 1 = Ver tiendas
        if (option === 1) {
            stores = await getAllStores();
        if (stores.length === 0) {
            await message.reply(getNoStoresMessage());
            return;
        }
        const storesInfo = buildFriendlyStoresInfo(stores);
        await message.reply(storesInfo);
            await createStoreButtonsMenu(stores, message, client, from);
            await updateUserSession(userId, {
                conversationState: 'selecting_store',
                selectedStore: null,
                storeName: null,
                currentProductsMap: null,
                currentCategory: null
            });
            return;
        }
        
        // 2 = Ver catálogo de la tienda seleccionada
        if (option === 2) {
            const store = stores.find(s => s.id === session.selectedStore);
            
            if (!store) {
                await message.reply(getNoStoreSelectedMessage());
                return;
            }
            
            const products = await getCatalogCached(session.selectedStore, 200);
            const categoryMenu = formatCategoryMenu(products, store.name);
            await updateUserSession(userId, { categoryMap: categoryMenu.categories, conversationState: 'browsing_categories' });
            
            await message.reply(
                `📚 *CATÁLOGO COMPLETO - ${store.name}*\n\n${categoryMenu.text}\n\n` +
                '🔢 También puedes responder con:\n' +
                '   1️⃣ Tiendas\n' +
                '   2️⃣ Catálogo\n' +
                '   3️⃣ Carrito\n' +
                '   4️⃣ Mis pedidos\n' +
                '   5️⃣ Pago\n'
            );
            await createCategoryListMenu(categoryMenu.categories, store.name, message);
            return;
        }
        
        // 3 = Ver carrito
        if (option === 3) {
            const cart = await getCart(userId);
            if (!cart || cart.length === 0) {
                await message.reply(getEmptyCartMessage());
                return;
            }
            
            let cartText = '🛒 *TU CARRITO DE COMPRAS*\n\n';
            let total = 0;
            cart.forEach((item, i) => {
                const name = item.productName || item.name || 'Producto';
                const price = item.unitPrice || item.price || 0;
                const quantity = item.quantity || 1;
                const subtotal = item.subtotal || (price * quantity);
                cartText += `${i + 1}. *${name}*\n   ${quantity}x $${price.toFixed(2)} = $${subtotal.toFixed(2)}\n\n`;
                total += subtotal;
            });
            
            cartText += `━━━━━━━━━━━━━━━━━━━━\n`;
            cartText += `💰 *TOTAL: $${total.toFixed(2)}*\n`;
            cartText += `━━━━━━━━━━━━━━━━━━━━\n\n`;
            cartText += `💡 Escribe "eliminar [número]" para quitar un producto o "comprar" para finalizar.\n`;
            await message.reply(cartText);
            
            // Menú de acciones del carrito (igual que en intent.view_cart)
            const sections = [{
                title: 'Acciones del carrito',
                rows: [
                    { id: 'cart_finalize', title: '✅ Completar pedido', description: 'Confirmar compra y datos de entrega' },
                    { id: 'cart_edit', title: '🛍️ Seguir comprando', description: 'Volver al catálogo' },
                    { id: 'cart_clear', title: '🗑️ Vaciar carrito', description: 'Borrar todo y empezar de nuevo' }
                ]
            }];
            
            try {
                await client.sendMessage(from, '', {
                    sections,
                    title: 'Elige qué hacer',
                    footer: 'También puedes escribir: comprar / catalogo / vaciar'
                });
            } catch (error) {
                logger.warn('Error creando menú del carrito (comando numérico)', { error: error.message });
            }
            return;
        }
        
        // 4 = Ver historial de pedidos
        logger.info('Verificando comando 4', { userId, option, optionType: typeof option, isEqual: option === 4, isStrictEqual: option === 4 });
        if (option === 4) {
            logger.info('Ejecutando comando 4 - Historial de pedidos', { userId });
            try {
                const orders = await getUserOrderHistory(userId, 10);
                logger.info('Pedidos obtenidos para comando 4', { userId, count: orders.length });
                
                const formatted = formatOrderHistory(orders, true); // Incluir botones
                logger.info('Formato generado para comando 4', { 
                    userId, 
                    hasFormatted: !!formatted,
                    isString: typeof formatted === 'string',
                    hasSections: !!(formatted && formatted.sections),
                    sectionsLength: formatted?.sections?.length,
                    rowsLength: formatted?.sections?.[0]?.rows?.length
                });
                
                // Enviar mensaje con botones interactivos si hay pedidos
                if (formatted && formatted.sections && formatted.sections.length > 0 && formatted.sections[0].rows && formatted.sections[0].rows.length > 0) {
                    try {
                        logger.info('Enviando historial con botones (comando 4)', { userId });
                        await client.sendMessage(from, formatted.text, {
                            sections: formatted.sections,
                            title: "Mis Pedidos",
                            footer: "Selecciona un pedido para ver detalles"
                        });
                        logger.info('Historial enviado exitosamente con botones (comando 4)', { userId });
                    } catch (error) {
                        logger.error('Error mostrando historial con botones (comando 4), usando texto', { 
                            error: error.message, 
                            stack: error.stack,
                            userId 
                        });
                        await message.reply(typeof formatted === 'string' ? formatted : formatted.text);
                    }
                } else {
                    logger.info('Enviando historial sin botones (comando 4)', { userId });
                    await message.reply(typeof formatted === 'string' ? formatted : formatted.text);
                }
            } catch (error) {
                logger.error('Error ejecutando comando 4 - Historial', { 
                    error: error.message, 
                    stack: error.stack,
                    userId 
                });
                await message.reply('❌ Error al obtener tu historial de pedidos. Por favor intenta de nuevo.');
            }
            return;
        }
        
        // 5 = Ver datos de pago
        if (option === 5) {
            logger.info('Comando 5 - Datos de pago solicitado', { userId, conversationState: session.conversationState });
            await sendPaymentInfo(message, client, from);
            return;
        }
        
        // Si el número no es una opción válida, dejar que el flujo normal maneje el mensaje
        logger.warn('Comando numérico no reconocido', { userId, option, optionType: typeof option });
    }
    
    // Atajo: historial de pedidos (antes de otros atajos)
    const wantsOrderHistory = [
        'mis pedidos', 'pedidos', 'historial', 'mis compras', 'compras anteriores', 
        'historial de pedidos', 'ver mis pedidos', 'mis ordenes', 'mis órdenes', 
        'compras', 'qué pedí', 'que pedi', 'mis compras anteriores', 'pedidos anteriores', 
        'ver pedidos', 'listado de pedidos'
    ].includes(userMessage);
    if (wantsOrderHistory) {
        logger.info('Historial de pedidos solicitado (atajo directo)', { userId, from: message.from });
        const orders = await getUserOrderHistory(userId, 10);
        logger.info('Pedidos encontrados (atajo)', { userId, count: orders.length, orderNumbers: orders.map(o => o.orderNumber) });
        
        const formatted = formatOrderHistory(orders, true);
        
        if (formatted && formatted.sections && formatted.sections.length > 0 && formatted.sections[0].rows && formatted.sections[0].rows.length > 0) {
            try {
                await client.sendMessage(from, formatted.text, {
                    sections: formatted.sections,
                    title: "Mis Pedidos",
                    footer: "Selecciona un pedido para ver detalles"
                });
            } catch (error) {
                logger.error('Error mostrando historial con botones (atajo), usando texto', { error: error.message });
                await message.reply(typeof formatted === 'string' ? formatted : formatted.text);
            }
        } else {
            await message.reply(typeof formatted === 'string' ? formatted : formatted.text);
        }
        return;
    }
    
    // Atajo: volver al menú de tiendas o corregir selección
    const wantsStoreMenu = [
        'tiendas', 'tienda', 'menu', 'menú', 'volver', 'regresar', 'cambiar tienda', 'otra tienda', 'inicio'
    ].includes(userMessage);
    if (wantsStoreMenu) {
        stores = await getAllStores();
        if (stores.length === 0) {
            await message.reply(getNoStoresMessage());
            return;
        }
        const storesInfo = buildFriendlyStoresInfo(stores);
        await message.reply(storesInfo);
        await createStoreButtonsMenu(stores, message, client, from);
        await updateUserSession(userId, {
            conversationState: 'selecting_store',
            selectedStore: null,
            storeName: null,
            currentProductsMap: null,
            currentCategory: null
        });
        return;
    }

    // Atajo: detectar "pagar pedido X" o "pagar X" (específico)
    if (session.conversationState !== 'pending_payment_choice' && session.conversationState !== 'selecting_order_to_pay') {
        const payOrderPattern = /pagar\s+(?:pedido\s*)?#?(\d+)/i;
        const payOrderMatch = userMessage.match(payOrderPattern);
        
        if (payOrderMatch) {
            const orderNumberOrId = parseInt(payOrderMatch[1], 10);
            logger.info('Comando "pagar pedido X" detectado', { userId, orderNumberOrId });
            
            // Buscar el pedido en el historial del usuario
            const normalizedUserId = userId.includes('@') ? userId.split('@')[0] : userId;
            const userOrders = await getUserOrderHistory(normalizedUserId, 50);
            
            // Buscar por número de pedido o ID
            let targetOrder = null;
            for (const order of userOrders) {
                if (order.status === 'pending' && 
                    (order.orderNumber === orderNumberOrId || 
                     order.orderId.endsWith(orderNumberOrId.toString()) ||
                     parseInt(order.orderId.slice(-6), 16) === orderNumberOrId)) {
                    targetOrder = order;
                    break;
                }
            }
            
            if (targetOrder) {
                // Obtener el pedido completo de la BD
                try {
                    const fullOrder = await getOrderById(targetOrder.orderId);
                    if (fullOrder && fullOrder.status === 'pending') {
                        // getOrderById retorna objeto formateado con orderId (string), no _id
                        const orderNumber = fullOrder.orderNumber || (fullOrder.orderId ? fullOrder.orderId.slice(-6) : 'N/A');
                        await updateUserSession(userId, {
                            conversationState: 'default',
                            selectedOrderForPayment: fullOrder.orderId
                        });
                        await sendPaymentInfo(message, client, from, orderNumber, fullOrder.orderId);
                        return;
                    }
                } catch (error) {
                    logger.error('Error obteniendo pedido para pago', { userId, orderId: targetOrder.orderId, error: error.message });
                }
            }
            
            // Si no se encontró, informar al usuario
            await message.reply(
                `❌ No se encontró un pedido pendiente #${orderNumberOrId}.\n\n` +
                `💡 Escribe "mis pedidos" para ver tus pedidos pendientes.`
            );
            return;
        }
    }
    
    // Atajo: mostrar datos de pago en cualquier momento (excepto si está en pending_payment_choice donde ya se maneja)
    // Detectar múltiples variaciones de solicitud de pago
    if (session.conversationState !== 'pending_payment_choice' && session.conversationState !== 'selecting_order_to_pay') {
        const paymentKeywords = [
            'pago', 'pagar', 'transferencia', 'comprobante', 
            'datos de pago', 'informacion de pago', 'información de pago',
            'como pago', 'cómo pago', 'donde pago', 'dónde pago',
            'quiero pagar', 'necesito pagar', 'deseo pagar',
            'metodo de pago', 'método de pago', 'forma de pago',
            'cuenta bancaria', 'clabe', 'banco', 'numero de cuenta', 'número de cuenta',
            'referencia', 'deposito', 'depósito'
        ];
        const wantsPaymentInfo = paymentKeywords.some(keyword => userMessage.includes(keyword));
    if (wantsPaymentInfo) {
            logger.info('Solicitud de información de pago detectada (atajo general)', { userId, userMessage, conversationState: session.conversationState });
        await sendPaymentInfo(message, client, from);
        return;
        }
    }

    // ========================
    // 2. SALUDOS - MOSTRAR TIENDAS (DEBE IR PRIMERO)
    // ========================
    const intent = processMessage(userMessage);
    
    if (intent.type === 'greeting') {
        // Cargar tiendas de la base de datos
        stores = await getAllStores();
        
        if (stores.length === 0) {
            await message.reply(getNoStoresMessage());
            return;
        }

        const storesInfo = buildFriendlyStoresInfo(stores);
        await message.reply(storesInfo);
        
        await createStoreButtonsMenu(stores, message, client, from);
        await updateUserSession(userId, { 
            conversationState: 'selecting_store',
            selectedStore: null,
            storeName: null
        });
        logger.info('Tiendas mostradas, estado actualizado a selecting_store', { userId, storesCount: stores.length });
        return;
    }

    // ========================
    // 3. SELECCIONAR TIENDA POR NÚMERO (VERIFICAR ESTADO PRIMERO)
    // ========================
    // Si está en modo selección de tienda y escribe un número, procesar como selección de tienda
    // IMPORTANTE: Esta verificación debe ir ANTES de procesar otros intents
    const isSelectingStore = session.conversationState === 'selecting_store';
    const isNumber = /^\d+$/.test(userMessage.trim());
    
    if (isSelectingStore && isNumber) {
        logger.info('Procesando selección de tienda por número', { userId, number: userMessage.trim(), state: session.conversationState });
        // Cargar tiendas si no están cargadas
        if (!stores || stores.length === 0) {
            stores = await getAllStores();
            if (!stores || stores.length === 0) {
                await message.reply(getNoStoresMessage());
                return;
            }
        }
        
        // Convertir el número del mensaje a índice (restar 1 porque las listas empiezan en 1)
        const storeNumber = parseInt(userMessage.trim(), 10);
        const storeIndex = storeNumber - 1;
        
        logger.info('Selección de tienda por número', { userId, storeNumber, storeIndex, totalStores: stores.length });
        
        if (storeIndex >= 0 && storeIndex < stores.length) {
            const store = stores[storeIndex];
            const storeId = store.id;
            
            logger.info('Tienda seleccionada', { userId, storeId, storeName: store.name });
            
            // IMPORTANTE: Actualizar sesión ANTES de continuar
            await updateUserSession(userId, {
                selectedStore: storeId,
                storeName: store.name,
                conversationState: 'store_selected'
            });
            
            await getCatalogCached(storeId, 200);

            // Obtener URL actualizada (puede ser ngrok si está disponible)
            let currentCatalogUrl = CATALOG_BASE_URL;
            try {
                const ngrokUrl = await getNgrokUrl();
                if (ngrokUrl) {
                    currentCatalogUrl = ngrokUrl;
                    CATALOG_BASE_URL = ngrokUrl; // Actualizar para próximos usos
                }
            } catch (e) {
                // Usar URL actual si falla
            }
            
            // Generar link del catálogo web
            const catalogUrl = `${currentCatalogUrl}/catalog/${storeId}`;
            
            const storeSummary = getStoreSelectedMessage(store.name, catalogUrl);
            await message.reply(storeSummary);
            return;
        } else {
            logger.warn('Número de tienda inválido', { userId, storeNumber, totalStores: stores.length });
            await message.reply(`❌ Número inválido. Por favor, escribe un número entre 1 y ${stores.length}, o toca el botón de la tienda.\n\n🔄 Envía "tiendas" o "menu" para volver a ver la lista.`);
            return;
        }
    }



    // ========================
    // 6. AGREGAR AL CARRITO
    // ========================
    if (intent.type === 'add_to_cart' && session.currentProduct) {
        const quantity = intent.quantity || 1;
        const result = await addToCart(userId, session.currentProduct._id.toString(), quantity);
        if (result.success) {
            const cart = await getCart(userId);
            const total = cart.reduce((sum, item) => sum + (item.subtotal || 0), 0);
            await message.reply(getItemAddedMessage(session.currentProduct.name || 'Producto', quantity, total));
        } else {
            await message.reply(result.message);
        }
        return;
    }

    // ========================
    // 7. VER CARRITO (MEJORADO)
    // ========================
    if (intent.type === 'view_cart') {
        const cart = await getCart(userId);
        if (!cart || cart.length === 0) {
            await message.reply(getEmptyCartMessage());
            return;
        }
        
        let cartText = '🛒 *TU CARRITO DE COMPRAS*\n\n';
        let total = 0;
        cart.forEach((item, i) => {
            const name = item.productName || item.name || 'Producto';
            const price = item.unitPrice || item.price || 0;
            const quantity = item.quantity || 1;
            const subtotal = item.subtotal || (price * quantity);
            cartText += `${i + 1}. *${name}*\n   ${quantity}x $${price.toFixed(2)} = $${subtotal.toFixed(2)}\n\n`;
            total += subtotal;
        });
        
        cartText += `━━━━━━━━━━━━━━━━━━━━\n`;
        cartText += `💰 *TOTAL: $${total.toFixed(2)}*\n`;
        cartText += `━━━━━━━━━━━━━━━━━━━━\n\n`;
        cartText += `💡 Escribe "eliminar [número]" para quitar un producto o "comprar" para finalizar.\n`;
        await message.reply(cartText);

        // Menú de acciones del carrito mejorado
        const sections = [{
            title: 'Acciones del carrito',
            rows: [
                { id: 'cart_finalize', title: '✅ Completar pedido', description: 'Confirmar compra y datos de entrega' },
                { id: 'cart_edit', title: '🛍️ Seguir comprando', description: 'Volver al catálogo' },
                { id: 'cart_clear', title: '🗑️ Vaciar carrito', description: 'Borrar todo y empezar de nuevo' }
            ]
        }];

        try {
            await client.sendMessage(from, '', {
                sections,
                title: 'Elige qué hacer',
                footer: 'También puedes escribir: comprar / catalogo / vaciar'
            });
        } catch (error) {
            logger.warn('Error creando menú del carrito', { error: error.message });
        }
        return;
    }
    
    // ========================
    // 7B. ELIMINAR DEL CARRITO
    // ========================
    if (intent.type === 'remove_from_cart' && intent.productNumber) {
        const result = await removeFromCart(userId, intent.productNumber);
        await message.reply(getItemRemovedMessage());
        
        const cart = await getCart(userId);
        if (cart.length > 0) {
            const total = cart.reduce((sum, item) => sum + item.subtotal, 0);
            await message.reply(`🛒 Tu carrito ahora tiene ${cart.length} producto${cart.length > 1 ? 's' : ''}. Total: $${total.toFixed(2)}\n\n💡 Puedes seguir comprando o escribir "comprar" para finalizar.`);
        } else {
            await message.reply(getEmptyCartMessage());
        }
        return;
    }

    // ========================
    // 8. FINALIZAR COMPRA
    // ========================
    if (intent.type === 'finalize_order') {
        const cart = await getCart(userId);
        if (!cart || cart.length === 0) {
            await message.reply('❌ Tu carrito está vacío');
            return;
        }
        
        const total = cart.reduce((sum, item) => sum + (item.subtotal || 0), 0);
        await updateUserSession(userId, { conversationState: 'collecting_customer_info' });
        
        await message.reply(getOrderConfirmationMessage(cart, total));
        return;
    }

    // ========================
    // 8B. CONTINUAR COMPRANDO
    // ========================
    if (intent.type === 'continue_shopping') {
        const cart = await getCart(userId);
        await message.reply(getContinueShoppingMessage(cart?.length || 0));
        return;
    }

    // ========================
    // 8C. VACIAR CARRITO
    // ========================
    if (intent.type === 'clear_cart') {
        const cart = await getCart(userId);
        if (!cart || cart.length === 0) {
            await message.reply('🛒 Tu carrito ya está vacío. ¡Agrega productos para comenzar a comprar! 😊');
            return;
        }
        
        const result = await clearCart(userId);
        await message.reply(getCartClearedMessage());
        return;
    }

    // ========================
    // 8D. VER CATÁLOGO COMPLETO
    // ========================
    if (intent.type === 'catalog') {
        const store = stores.find(s => s.id === session.selectedStore);
        
        if (!store) {
            await message.reply(getNoStoreSelectedMessage());
            return;
        }
        
        const products = await getCatalogCached(session.selectedStore, 200);
        const categoryMenu = formatCategoryMenu(products, store.name);
        await updateUserSession(userId, { categoryMap: categoryMenu.categories, conversationState: 'browsing_categories' });
        
        await message.reply(`📚 *CATÁLOGO COMPLETO - ${store.name}*\n\n${categoryMenu.text}\n\n🔄 Escribe "tiendas" o "menu" para cambiar de tienda.`);
        await createCategoryListMenu(categoryMenu.categories, store.name, message);
        return;
    }

    // ========================
    // 9. PROCESAR INFORMACIÓN DEL CLIENTE (CON VALIDACIÓN)
    // ========================
    if (session.conversationState === 'collecting_customer_info') {
        const cart = await getCart(userId);
        const total = cart.reduce((sum, item) => sum + (item.subtotal || 0), 0);
        
        if (userMessage.toLowerCase() === 'cancelar') {
            await updateUserSession(userId, { conversationState: 'default' });
            await message.reply(getOrderCancelledMessage());
            return;
        }
        
        // Validar y extraer información del cliente
        const customerInfo = parseCustomerInfo(message.body);
        
        if (!customerInfo.isValid) {
            await message.reply(getInvalidCustomerInfoMessage(customerInfo.errors));
            return;
        }
        
        // Formatear información del cliente para guardar (formato texto para compatibilidad)
        const formattedInfo = `Nombre: ${customerInfo.name}\nTeléfono: ${customerInfo.phone}\nDirección: ${customerInfo.address}${customerInfo.notes ? `\nNotas: ${customerInfo.notes}` : ''}`;
        
        // Crear objeto estructurado de customerInfo para búsquedas
        const customerInfoStructured = {
            name: customerInfo.name,
            phone: customerInfo.phone,
            address: customerInfo.address,
            notes: customerInfo.notes || ''
        };
        
        // Obtener la tienda seleccionada (requerida)
        const storeId = session.selectedStore;
        
        // Validación explícita con logs detallados
        console.log('🔍 Verificando storeId antes de crear pedido:', {
            storeId: storeId,
            storeIdType: typeof storeId,
            storeIdIsNull: storeId === null,
            storeIdIsUndefined: storeId === undefined,
            storeIdIsEmpty: storeId === '',
            sessionSelectedStore: session.selectedStore
        });
        
        if (!storeId || storeId === null || storeId === undefined || storeId === '') {
            console.error('❌ ERROR: storeId es null, undefined o vacío', { userId, storeId, session });
            await message.reply('❌ No se ha seleccionado una tienda. Por favor, selecciona una tienda primero escribiendo "tiendas" o "menu".');
            await updateUserSession(userId, { conversationState: 'default' });
            return;
        }
        
        let store = await getStoreById(storeId);
            if (!store) {
                // Intentar buscar en el array de stores cargado
                store = stores.find(s => s.id === storeId);
            }
        
        if (!store) {
            console.error('❌ ERROR: Tienda no encontrada con storeId:', { storeId, userId });
            await message.reply('❌ No se encontró la tienda seleccionada. Por favor, selecciona una tienda nuevamente escribiendo "tiendas" o "menu".');
            await updateUserSession(userId, { conversationState: 'default', selectedStore: null });
            return;
        }
        
        // Validación final antes de crear el pedido
        if (!storeId || storeId === null || storeId === undefined || storeId === '') {
            console.error('❌ ERROR CRÍTICO: storeId es null/undefined antes de createOrder', { userId, storeId, store });
            await message.reply('❌ Error interno: No se pudo identificar la tienda. Por favor, intenta nuevamente.');
            return;
        }
        
        console.log('✅ storeId válido antes de createOrder:', { storeId, storeName: store.name, userId });
        
        try {
            // Preparar items para el backend (formato esperado por el backend)
            const items = cart.map(item => ({
                id: item.productId, // ID del producto
                productId: item.productId, // También incluir como productId
                name: item.productName || item.name || 'Producto',
                productName: item.productName || item.name || 'Producto',
                quantity: item.quantity || 1,
                price: item.unitPrice || item.price || 0,
                unitPrice: item.unitPrice || item.price || 0,
                subtotal: item.subtotal || ((item.unitPrice || item.price || 0) * (item.quantity || 1))
            }));
            
            // IMPORTANTE: Guardar el cart ANTES de limpiarlo para usarlo después
            const cartCopy = JSON.parse(JSON.stringify(cart)); // Copia profunda del carrito
            
            // Crear el pedido en el backend externo (NO guardar directamente en MongoDB)
            const order = await createOrderInBackend(
                storeId,
                customerInfoStructured, // customerInfo
                items,
                total,
                'whatsapp', // source
                userId // userWhatsAppId
            );
            
            // Obtener el orderId y orderNumber de forma segura ANTES de limpiar el carrito
            const orderIdStr = order._id ? (typeof order._id === 'string' ? order._id : order._id.toString()) : (order.orderId || null);
            const orderNumber = order.orderNumber || (orderIdStr ? orderIdStr.slice(-6) : 'N/A');
            
            logger.info('Pedido creado exitosamente en backend', { userId, orderId: orderIdStr, orderNumber, total, storeId });
            
            // Formatear fecha y hora
            const now = new Date();
            const dateStr = now.toLocaleDateString('es-MX', { 
                year: 'numeric', 
                month: 'long', 
                day: 'numeric' 
            });
            const timeStr = now.toLocaleTimeString('es-MX', { 
                hour: '2-digit', 
                minute: '2-digit' 
            });
            
            // Crear ticket estructurado con formato compatible con WhatsApp
            let ticket = `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
            ticket += `        🎫 *RESUMEN DE TU PEDIDO* 🎫\n`;
            ticket += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
            ticket += `📋 *FOLIO:* #${orderNumber}\n`;
            ticket += `📅 *FECHA:* ${dateStr}\n`;
            ticket += `🕐 *HORA:* ${timeStr}\n\n`;
            ticket += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
            ticket += `👤 *INFORMACIÓN DEL CLIENTE*\n`;
            ticket += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
            ticket += `*Nombre:* ${customerInfo.name}\n`;
            ticket += `*Teléfono:* ${customerInfo.phone}\n`;
            ticket += `*Dirección:* ${customerInfo.address}\n`;
            if (customerInfo.notes) {
                ticket += `*Referencias:* ${customerInfo.notes}\n`;
            }
            ticket += `\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
            ticket += `🛍️ *PRODUCTOS*\n`;
            ticket += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
            
            cartCopy.forEach((item, index) => {
                const itemName = item.productName || item.name || 'Producto';
                const quantity = item.quantity || 1;
                const unitPrice = item.unitPrice || item.price || 0;
                const subtotal = item.subtotal || (unitPrice * quantity);
                
                ticket += `${index + 1}. *${itemName}*\n`;
                ticket += `   Cantidad: ${quantity} x $${unitPrice.toFixed(2)}\n`;
                ticket += `   Subtotal: $${subtotal.toFixed(2)}\n`;
                if (index < cartCopy.length - 1) {
                    ticket += `\n`;
                }
            });
            
            ticket += `\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
            ticket += `💰 *TOTAL:* $${total.toFixed(2)}\n`;
            ticket += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
            
            await message.reply(ticket);
            
            // Limpiar el carrito DESPUÉS de usarlo
            clearCart(userId);
            
            // Cambiar estado para esperar decisión del cliente
            await updateUserSession(userId, { 
                conversationState: 'pending_payment_choice',
                lastOrderId: orderIdStr,
                lastOrderNumber: order.orderNumber,
                selectedOrderForPayment: orderIdStr // Guardar para cuando envíe el comprobante
            });
            
            // Enviar mensaje de confirmación del pedido
            await message.reply(
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                `    ✅ *PEDIDO #${orderNumber} REGISTRADO* ✅\n` +
                `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n` +
                `🎉 ¡Tu pedido ha sido registrado exitosamente!\n\n` +
                `📋 A continuación recibirás la información para realizar el pago.\n\n` +
                `💡 *Después de pagar:*\n` +
                `   Envía una foto de tu comprobante aquí mismo`
            );
            
            // Construir objeto order con la información que tenemos para sendPaymentInfo
            // Usar cartCopy que guardamos antes de limpiar
            const orderForPayment = {
                _id: orderIdStr,
                orderId: orderIdStr,
                orderNumber: order.orderNumber,
                total: total,
                items: cartCopy.map(item => ({
                    productId: item.productId,
                    productName: item.productName || item.name || 'Producto',
                    quantity: item.quantity || 1,
                    unitPrice: item.unitPrice || item.price || 0,
                    subtotal: item.subtotal || ((item.unitPrice || item.price || 0) * (item.quantity || 1))
                })),
                customerInfo: customerInfoStructured,
                status: 'pending',
                createdAt: new Date()
            };
            
            // Enviar información de pago automáticamente con el objeto order construido
            console.log('📤 Enviando información de pago automática al cliente...', { userId, orderNumber, itemsCount: orderForPayment.items.length });
            try {
                const paymentText = await getPaymentText(orderForPayment, orderNumber);
                console.log('✅ Texto de pago generado, enviando al cliente...', { userId, textLength: paymentText.length });
                await message.reply(paymentText);
                console.log('✅ Información de pago enviada exitosamente al cliente', { userId });
                
                // Intentar enviar imagen si existe
                try {
                    if (fs.existsSync(PAYMENT_IMAGE_PATH)) {
                        const media = MessageMedia.fromFilePath(PAYMENT_IMAGE_PATH);
                        await client.sendMessage(from, media, { caption: '📸 Referencia de transferencia bancaria' });
                        logger.info('Imagen de pago enviada exitosamente', { userId });
                    } else {
                        logger.debug('Imagen de pago no encontrada (opcional)', { userId, path: PAYMENT_IMAGE_PATH });
                    }
                } catch (imgError) {
                    logger.warn('No se pudo enviar imagen de transferencia', { userId, error: imgError.message });
                }
            } catch (paymentError) {
                console.error('❌ Error enviando información de pago automática', { userId, error: paymentError.message, stack: paymentError.stack });
                logger.error('Error enviando información de pago automática', { userId, error: paymentError.message, stack: paymentError.stack });
                // Si falla, intentar con sendPaymentInfo normal
                try {
                    await sendPaymentInfo(message, client, from, orderNumber, orderIdStr);
                } catch (fallbackError) {
                    console.error('❌ Error también en fallback sendPaymentInfo', { userId, error: fallbackError.message });
                    await message.reply('❌ Hubo un problema al enviar la información de pago. Por favor escribe "pago" para recibirla.');
                }
            }
            
            // Enviar menú con botones para acciones adicionales (opcional)
            try {
                const sections = [{
                    title: 'Acciones del pedido',
                    rows: [
                        { id: `pay_order_${orderIdStr}`, title: '💳 Ver datos de pago', description: 'Ver información de transferencia' },
                        { id: `edit_order_${orderIdStr}`, title: '✏️ Editar pedido', description: 'Modificar información' }
                    ]
                }];
                await client.sendMessage(from, '', {
                    sections,
                    title: 'Opciones adicionales',
                    footer: 'O escribe: "pagar" / "editar"'
                });
            } catch (buttonError) {
                logger.debug('No se pudo enviar botones, usando solo texto', { error: buttonError.message });
            }

            // Enviar mensaje a la tienda con la información del pedido
            console.log('\n📤 Intentando enviar notificación a la tienda...');
            console.log(`   StoreId: ${storeId}`);
            console.log(`   Tienda encontrada: ${store ? 'Sí' : 'No'}`);
            if (store) {
                console.log(`   Nombre tienda: ${store.name}`);
                console.log(`   Teléfono tienda: ${store.phone || 'NO DISPONIBLE'}`);
            }
            
            if (store && store.phone) {
                try {
                    // Normalizar número de teléfono para WhatsApp
                    let storePhone = store.phone.replace(/\D/g, ''); // Eliminar caracteres no numéricos
                    console.log(`   Teléfono original: ${store.phone}`);
                    console.log(`   Teléfono normalizado (solo dígitos): ${storePhone} (${storePhone.length} dígitos)`);
                    
                    // Lógica de normalización mejorada
                    if (storePhone.length === 10) {
                        // Número local de 10 dígitos, agregar código de país de México (52)
                        storePhone = '52' + storePhone;
                        console.log(`   ✅ Número local → Agregado código 52: ${storePhone}`);
                    } else if (storePhone.length === 11 && storePhone.startsWith('1')) {
                        // Número de Estados Unidos/Canadá (código 1), quitar el 1 y agregar 52
                        // O mantenerlo si realmente es de USA/Canadá
                        // Por ahora, asumimos que es mexicano y quitamos el 1
                        storePhone = '52' + storePhone.substring(1);
                        console.log(`   ⚠️  Número con código 1 → Convertido a México: ${storePhone}`);
                    } else if (storePhone.length === 12 && storePhone.startsWith('52')) {
                        // Ya tiene código de país de México
                        console.log(`   ✅ Ya tiene código de país México: ${storePhone}`);
                    } else if (storePhone.length === 13 && storePhone.startsWith('521')) {
                        // Tiene 521 (México + 1), quitar el 1 extra
                        storePhone = '52' + storePhone.substring(2);
                        console.log(`   ⚠️  Número con 521 → Corregido a 52: ${storePhone}`);
                    } else if (storePhone.length < 10) {
                        console.error(`   ❌ Número inválido: solo tiene ${storePhone.length} dígitos (mínimo 10)`);
                        logger.warn('Número de teléfono de tienda inválido', { storeId, phone: store.phone, normalized: storePhone, length: storePhone.length });
                        storePhone = null;
                    } else if (storePhone.length > 12 && !storePhone.startsWith('52')) {
                        // Tiene código de país diferente, intentar extraer solo los últimos 10 dígitos y agregar 52
                        const last10 = storePhone.substring(storePhone.length - 10);
                        storePhone = '52' + last10;
                        console.log(`   ⚠️  Número largo → Extraídos últimos 10 dígitos + código 52: ${storePhone}`);
                    } else {
                        console.log(`   ✅ Número con formato especial: ${storePhone}`);
                    }
                    
                    if (storePhone) {
                        const storeWhatsAppId = `${storePhone}@c.us`;
                        console.log(`   WhatsApp ID: ${storeWhatsAppId}`);
                        
                        // Convertir carrito al formato de items para el ticket
                        const ticketItems = cart.map(item => ({
                            name: item.productName || item.name || 'Producto',
                            quantity: item.quantity || 1,
                            price: item.unitPrice || item.price || 0
                        }));
                        
                        // Crear mensaje para la tienda usando el formateador mejorado
                        const storeMessage = formatStoreTicket({
                            orderNumber: order.orderNumber || order._id.toString().slice(-6),
                            storeName: store.name,
                            date: now,
                            customerInfo: {
                                name: customerInfo.name,
                                phone: customerInfo.phone,
                                address: customerInfo.address,
                                notes: customerInfo.notes
                            },
                            items: ticketItems,
                            total: total,
                            origin: 'whatsapp'
                        });
                        
                        // Enviar mensaje a la tienda (Cloud API primero, luego WhatsApp Web)
                        let sent = false;
                        
                        // Intentar con Cloud API primero
                        if (isCloudAPIConfigured()) {
                            try {
                                await sendWhatsAppCloudMessage(storePhone, storeMessage);
                                logger.info('✅ Notificación de pedido enviada a tienda (Cloud API)', { 
                                    storeId, 
                                    storeName: store.name, 
                                    storePhone,
                                    orderNumber: order.orderNumber 
                                });
                                sent = true;
                            } catch (cloudError) {
                                if (cloudError.isAccountLocked || cloudError.code === 131031) {
                                    logger.warn('⚠️ Cuenta de Meta bloqueada - Usando WhatsApp Web como respaldo para nuevo pedido', {
                                        error: cloudError.message
                                    });
                                } else {
                                    logger.debug('Cloud API falló para pedido, intentando WhatsApp Web...', {
                                        error: cloudError.message
                                    });
                                }
                            }
                        }
                        
                        // Fallback a WhatsApp Web
                        if (!sent) {
                            try {
                        await client.sendMessage(storeWhatsAppId, storeMessage);
                                logger.info('✅ Notificación de pedido enviada a tienda (WhatsApp Web)', { 
                            storeId, 
                            storeName: store.name, 
                            storePhone, 
                            storeWhatsAppId,
                            orderNumber: order.orderNumber 
                        });
                            } catch (sendError) {
                                // Si falla, continuar - el pedido ya se guardó
                                logger.error('❌ Error enviando notificación a tienda (WhatsApp Web falló):', {
                                    storeId,
                                    storeName: store.name,
                                    storeWhatsAppId,
                                    storePhone,
                                    orderNumber: order.orderNumber,
                                    error: sendError.message
                                });
                            }
                        }
                    } else {
                        console.error(`   ❌ No se pudo enviar: número de teléfono inválido`);
                    }
                } catch (error) {
                    console.error(`   ❌ ERROR general al procesar notificación para la tienda:`);
                    console.error(`      ${error.message}`);
                    console.error(`      Stack: ${error.stack}`);
                    logger.error('Error general procesando notificación a la tienda', { 
                        storeId, 
                        storeName: store?.name,
                        storePhone: store?.phone,
                        error: error.message,
                        stack: error.stack
                    });
                    // No fallar el pedido si no se puede enviar el mensaje a la tienda
                }
            } else {
                if (!store) {
                    console.error(`   ❌ No se encontró la tienda con ID: ${storeId}`);
                } else if (!store.phone) {
                    console.error(`   ❌ La tienda "${store.name}" no tiene número de teléfono registrado`);
                }
                logger.warn('No se pudo enviar mensaje a la tienda: número de teléfono no disponible', { 
                    storeId, 
                    storeName: store?.name,
                    hasStore: !!store,
                    hasPhone: !!(store && store.phone)
                });
            }

            // NO enviamos información de pago aquí - el cliente debe elegir "pagar" primero
        } catch (error) {
            logger.error('Error creando pedido', { userId, error: error.message });
            await message.reply('❌ Error al crear el pedido. Por favor intenta de nuevo.\n\n👉 Escribe tu información nuevamente o "cancelar" para volver.');
        }
        return;
    }

    // ========================
    // 10. BÚSQUEDA DE PRODUCTOS
    // ========================
    if (intent.type === 'search' && intent.query && session.selectedStore) {
        const searchQuery = intent.query.trim();
        if (searchQuery.length > 2) {
            logger.info('Búsqueda de productos', { userId, query: searchQuery, storeId: session.selectedStore });
            
            const filters = {
                searchText: searchQuery,
                disponible: true
            };
            
            const results = await advancedSearch(filters);
            
            if (results.length === 0) {
                await message.reply(getNoSearchResultsMessage(searchQuery));
                return;
            }
            
            // Limitar a 10 resultados
            const limitedResults = results.slice(0, 10);
            
            let response = `🔍 *Resultados de búsqueda: "${searchQuery}"*\n\n`;
            response += `Encontré ${results.length} producto${results.length > 1 ? 's' : ''}:\n\n`;
            
            limitedResults.forEach((product, index) => {
                const name = product.name || 'Producto';
                const price = product.individualPrice || product.price || 0;
                const stock = product.stock || 0;
                response += `${index + 1}. *${name}*\n`;
                response += `   💰 $${price}`;
                if (stock > 0) {
                    response += ` | 📦 ${stock} disponibles`;
                } else {
                    response += ` | ❌ Sin stock`;
                }
                response += '\n\n';
            });
            
            if (results.length > 10) {
                response += `\n... y ${results.length - 10} más.\n\n`;
            }
            
            response += `💡 Escribe el número del producto para ver detalles o "catálogo" para ver todo.`;
            
            // Guardar resultados en sesión para selección por número
            await updateUserSession(userId, {
                currentProductsMap: limitedResults.reduce((acc, p) => {
                    acc[p._id.toString()] = p;
                    return acc;
                }, {}),
                conversationState: 'browsing_products'
            });
            
            await message.reply(response);
            return;
        }
    }

    // ========================
    // 11. HISTORIAL DE PEDIDOS
    // ========================
    if (intent.type === 'order_history') {
        logger.info('Historial de pedidos solicitado', { userId, intentType: intent.type, from: message.from });
        
        try {
        const orders = await getUserOrderHistory(userId, 10);
            logger.info('Pedidos encontrados', { userId, count: orders.length, orderNumbers: orders.map(o => o.orderNumber) });
        
        const formatted = formatOrderHistory(orders, true); // Incluir botones
            logger.info('Historial formateado', { userId, hasFormatted: !!formatted, isString: typeof formatted === 'string', hasSections: !!(formatted && formatted.sections) });
        
        // Enviar mensaje con botones interactivos si hay pedidos
        if (formatted && formatted.sections && formatted.sections.length > 0 && formatted.sections[0].rows && formatted.sections[0].rows.length > 0) {
            try {
                logger.info('Enviando historial con botones', { userId, sectionsCount: formatted.sections.length, rowsCount: formatted.sections[0].rows.length });
                await client.sendMessage(from, formatted.text, {
                    sections: formatted.sections,
                    title: "Mis Pedidos",
                    footer: "Selecciona un pedido para ver detalles"
                });
                    logger.info('Historial enviado exitosamente con botones', { userId });
            } catch (error) {
                logger.error('Error mostrando historial con botones, usando texto', { error: error.message, stack: error.stack });
                await message.reply(typeof formatted === 'string' ? formatted : formatted.text);
            }
        } else {
                logger.info('Enviando historial sin botones (sin pedidos o error)', { 
                    userId, 
                    hasFormatted: !!formatted,
                    isString: typeof formatted === 'string',
                    hasSections: !!(formatted && formatted.sections),
                    sectionsLength: formatted?.sections?.length,
                    rowsLength: formatted?.sections?.[0]?.rows?.length
                });
            await message.reply(typeof formatted === 'string' ? formatted : formatted.text);
            }
        } catch (error) {
            logger.error('Error obteniendo historial de pedidos', { userId, error: error.message, stack: error.stack });
            await message.reply('❌ Hubo un error al obtener tu historial de pedidos. Por favor intenta de nuevo.');
        }
        return;
    }
    
    // ========================
    // 12. DETALLES DE PEDIDO
    // ========================
    if (intent.type === 'order_details' && intent.orderNumber) {
        // Normalizar userId para búsqueda consistente (igual que en getUserOrderHistory)
        const normalizedUserId = userId.includes('@') ? userId.split('@')[0] : userId;
        
        logger.info('Buscando detalles de pedido', { 
            userId, 
            normalizedUserId,
            orderNumber: intent.orderNumber,
            from: message.from 
        });
        
        // Obtener SOLO los pedidos del usuario (esto ya filtra por usuario)
        const userOrders = await getUserOrderHistory(normalizedUserId, 50);
        logger.info('Pedidos del usuario obtenidos para detalles', { 
            userId: normalizedUserId, 
            count: userOrders.length, 
            orderNumbers: userOrders.map(o => o.orderNumber),
            searchingFor: intent.orderNumber
        });
        
        // Buscar el pedido SOLO en la lista del usuario
        // Buscar por orderNumber exacto
        let order = userOrders.find(o => o.orderNumber === intent.orderNumber);
        
        // Si no se encuentra por número exacto, intentar buscar por los últimos dígitos del orderId
        if (!order) {
            order = userOrders.find(o => {
                if (o.orderId) {
                    const lastDigits = o.orderId.slice(-6);
                    return lastDigits === intent.orderNumber.toString() || 
                           parseInt(lastDigits, 16) === intent.orderNumber;
                }
                return false;
            });
        }
        
        if (order) {
            // Validación adicional de seguridad: verificar que el pedido realmente pertenece al usuario
            const orderUserId = order.userWhatsAppId;
            const normalizedOrderUserId = orderUserId && orderUserId.includes('@') ? orderUserId.split('@')[0] : orderUserId;
            
            if (normalizedOrderUserId === normalizedUserId || !orderUserId) {
                logger.info('Pedido encontrado y validado', { 
                    userId: normalizedUserId, 
                    orderNumber: intent.orderNumber, 
                    orderId: order.orderId,
                    orderUserId: orderUserId,
                    orderStatus: order.status
                });
                
                const formatted = formatOrderDetails(order);
            await message.reply(formatted);
                
                // Si el pedido está pendiente, ofrecer la opción de pagar
                if (order.status === 'pending') {
                    await message.reply(
                        `💳 *¿Deseas pagar este pedido?*\n\n` +
                        `Escribe "pagar pedido ${order.orderNumber || intent.orderNumber}" para recibir los datos de transferencia.`
                    );
                }
        } else {
                logger.error('ERROR: Pedido encontrado pero NO pertenece al usuario', {
                    userId: normalizedUserId,
                    orderNumber: intent.orderNumber,
                    orderUserId: orderUserId,
                    normalizedOrderUserId
                });
                await message.reply(
                    `❌ No se encontró el pedido #${intent.orderNumber} en tu historial.\n\n` +
                    `💡 Escribe "mis pedidos" para ver todos tus pedidos disponibles.`
                );
            }
        } else {
            logger.warn('Pedido no encontrado en historial del usuario', { 
                userId: normalizedUserId, 
                orderNumber: intent.orderNumber, 
                userOrderNumbers: userOrders.map(o => o.orderNumber),
                userOrdersCount: userOrders.length
            });
            await message.reply(
                `❌ No se encontró el pedido #${intent.orderNumber} en tu historial.\n\n` +
                `💡 Escribe "mis pedidos" para ver todos tus pedidos disponibles.`
            );
        }
        return;
    }

    // ========================
    // 13. MENSAJE NO RECONOCIDO
    // ========================
    // Verificar si es una solicitud de ayuda
    const isHelpRequest = ['ayuda', 'help', 'comandos', 'que puedo hacer', 'qué puedo hacer', 'que puedo', 'qué puedo'].includes(userMessage);
    if (isHelpRequest) {
        await message.reply(getHelpMessage());
        return;
    }
    
    await message.reply(getUnrecognizedMessage());
}
