// Servicio para gestionar pedidos
import { getDatabaseConnection } from '../database/connection.js';
import mongoose from 'mongoose';

/**
 * Crea un nuevo pedido en la base de datos
 * @param {string} userId - ID de WhatsApp del usuario
 * @param {string} customerInfo - Información del cliente en formato texto (para compatibilidad)
 * @param {Array} cart - Carrito de compras
 * @param {number} total - Total del pedido
 * @param {string|null} storeId - ID de la tienda
 * @param {Object|null} customerInfoStructured - Información del cliente en formato objeto (opcional)
 */
export async function createOrder(userId, customerInfo, cart, total, storeId = null, customerInfoStructured = null) {
    try {
        await getDatabaseConnection();
        const db = mongoose.connection.db;
        
        // Obtener el siguiente número de pedido
        const lastOrder = await db.collection('orders')
            .findOne({}, { sort: { orderNumber: -1 } });
        
        const orderNumber = lastOrder ? lastOrder.orderNumber + 1 : 1;
        
        // Convertir carrito al formato de items
        const items = cart.map(item => ({
            productId: item.productId,
            productName: item.productName,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            subtotal: item.subtotal
        }));
        
        // Preparar customerInfo: usar el objeto estructurado si está disponible, sino el texto
        let finalCustomerInfo = customerInfo;
        if (customerInfoStructured) {
            // Si tenemos información estructurada, usarla (pero mantener el texto también para compatibilidad)
            finalCustomerInfo = {
                ...customerInfoStructured,
                _formattedText: customerInfo // Guardar también el formato texto para compatibilidad
            };
        } else if (typeof customerInfo === 'string') {
            // Si es string, intentar extraer información estructurada
            const phoneMatch = customerInfo.match(/Teléfono[:\s]+([^\n]+)/i);
            const nameMatch = customerInfo.match(/Nombre[:\s]+([^\n]+)/i);
            const addressMatch = customerInfo.match(/Dirección[:\s]+([^\n]+)/i);
            
            if (phoneMatch || nameMatch || addressMatch) {
                finalCustomerInfo = {
                    name: nameMatch ? nameMatch[1].trim() : '',
                    phone: phoneMatch ? phoneMatch[1].trim().replace(/\D/g, '') : '',
                    address: addressMatch ? addressMatch[1].trim() : '',
                    _formattedText: customerInfo
                };
            }
        }
        
        // Validar que storeId esté presente (requerido para identificar la tienda)
        if (!storeId) {
            console.error('❌ Error: storeId es requerido para crear un pedido', { userId, storeId });
            throw new Error('storeId es requerido para crear un pedido. El pedido debe estar asociado a una tienda.');
        }
        
        // Validar que storeId sea un string válido
        if (typeof storeId !== 'string' || storeId.trim() === '') {
            console.error('❌ Error: storeId debe ser un string no vacío', { userId, storeId, storeIdType: typeof storeId });
            throw new Error('storeId debe ser un string válido (ID de la tienda).');
        }
        
        console.log('✅ Creando pedido con storeId:', { storeId, storeIdType: typeof storeId, userId, orderNumber });
        
        // Validación final antes de crear ObjectId
        if (!storeId || storeId === null || storeId === undefined || storeId === '') {
            console.error('❌ ERROR CRÍTICO en createOrder: storeId es null/undefined antes de crear ObjectId', { storeId, userId });
            throw new Error('storeId es null o undefined. No se puede crear el pedido sin una tienda válida.');
        }
        
        let storeIdObjectId;
        try {
            storeIdObjectId = new mongoose.Types.ObjectId(storeId);
            console.log('✅ storeId convertido a ObjectId:', { storeId, storeIdObjectId: storeIdObjectId.toString() });
        } catch (error) {
            console.error('❌ ERROR: No se pudo convertir storeId a ObjectId', { storeId, error: error.message });
            throw new Error(`storeId inválido: ${storeId}. Debe ser un ObjectId válido de MongoDB.`);
        }
        
        const order = {
            userWhatsAppId: userId,
            customerInfo: finalCustomerInfo,
            items: items,
            status: 'pending', // pending, confirmed, processing, delivered, cancelled
            total: total,
            notes: '',
            storeId: storeIdObjectId, // ID de la tienda (requerido) - Ya validado y convertido
            orderNumber: orderNumber, // Agregar orderNumber al documento
            createdAt: new Date(),
            updatedAt: new Date()
        };
        
        console.log('📦 Objeto order antes de insertar:', { 
            hasStoreId: !!order.storeId, 
            storeId: order.storeId?.toString(),
            orderNumber: order.orderNumber,
            itemCount: order.items?.length 
        });
        
        const result = await db.collection('orders').insertOne(order);
        
        // Verificar que el documento se insertó correctamente
        const insertedOrder = await db.collection('orders').findOne({ _id: result.insertedId });
        if (!insertedOrder || !insertedOrder.storeId) {
            console.error('❌ ERROR CRÍTICO: El pedido se insertó pero no tiene storeId', {
                insertedId: result.insertedId,
                hasStoreId: !!insertedOrder?.storeId,
                order: insertedOrder
            });
        } else {
            console.log('✅ Pedido insertado correctamente con storeId:', {
                orderId: result.insertedId,
                storeId: insertedOrder.storeId.toString(),
                orderNumber: insertedOrder.orderNumber
            });
        }
        
        return {
            success: true,
            _id: result.insertedId,
            orderId: result.insertedId.toString(),
            orderNumber: orderNumber,
            storeId: storeId, // Incluir storeId en el objeto retornado (string original)
            order: {
                ...order,
                storeId: storeId // Incluir storeId como string también
            }
        };
    } catch (error) {
        console.error('Error al crear pedido:', error);
        throw new Error(error.message);
    }
}

/**
 * Obtiene un pedido por ID
 * Formatea el orderNumber para asegurar que esté en el formato correcto
 */
export async function getOrderById(orderId) {
    try {
        await getDatabaseConnection();
        const db = mongoose.connection.db;
        
        const order = await db.collection('orders').findOne({
            _id: new mongoose.Types.ObjectId(orderId)
        });
        
        if (!order) {
            return null;
        }
        
        // Extraer storeId de múltiples fuentes posibles
        let storeId = null;
        
        console.log('[getOrderById] Extrayendo storeId del pedido:', {
            hasStoreId: !!order.storeId,
            storeIdValue: order.storeId,
            storeIdType: typeof order.storeId,
            hasStore: !!order.store,
            storeValue: order.store,
            storeType: typeof order.store,
            storeConstructor: order.store?.constructor?.name,
            isObjectId: order.store?.constructor?.name === 'ObjectId'
        });
        
        if (order.storeId) {
            // Estructura antigua: storeId como string o ObjectId
            storeId = typeof order.storeId === 'string' ? order.storeId : order.storeId.toString();
            console.log('[getOrderById] storeId extraído de order.storeId:', storeId);
        } else if (order.store) {
            // Estructura nueva del backend: store como ObjectId o objeto poblado
            if (typeof order.store === 'string') {
                storeId = order.store;
                console.log('[getOrderById] storeId extraído de order.store (string):', storeId);
            } else if (order.store._id) {
                // Objeto poblado con _id
                storeId = typeof order.store._id === 'string' ? order.store._id : order.store._id.toString();
                console.log('[getOrderById] storeId extraído de order.store._id:', storeId);
            } else {
                // Intentar múltiples métodos para extraer el ObjectId
                try {
                    // Método 1: toString() si está disponible
                    if (order.store.toString && typeof order.store.toString === 'function') {
                        storeId = order.store.toString();
                        console.log('[getOrderById] storeId extraído de order.store.toString():', storeId);
                    }
                    // Método 2: Si es ObjectId de MongoDB, puede tener .toHexString()
                    else if (order.store.toHexString && typeof order.store.toHexString === 'function') {
                        storeId = order.store.toHexString();
                        console.log('[getOrderById] storeId extraído de order.store.toHexString():', storeId);
                    }
                    // Método 3: String() como último recurso
                    else {
                        storeId = String(order.store);
                        console.log('[getOrderById] storeId extraído usando String():', storeId);
                    }
                } catch (e) {
                    console.error('[getOrderById] Error extrayendo storeId:', e);
                    // Último intento: usar JSON.stringify y parsear
                    try {
                        const storeStr = JSON.stringify(order.store);
                        const parsed = JSON.parse(storeStr);
                        if (parsed.$oid) {
                            storeId = parsed.$oid;
                            console.log('[getOrderById] storeId extraído de JSON serializado:', storeId);
                        } else if (typeof parsed === 'string') {
                            storeId = parsed;
                            console.log('[getOrderById] storeId extraído de JSON string:', storeId);
                        }
                    } catch (jsonError) {
                        console.error('[getOrderById] Error en último intento con JSON:', jsonError);
                    }
                }
            }
        }
        
        if (!storeId) {
            console.error('[getOrderById] ⚠️ No se pudo extraer storeId del pedido:', {
                orderId: order._id?.toString(),
                orderKeys: Object.keys(order),
                storeId: order.storeId,
                store: order.store
            });
        }
        
        // Formatear orderNumber si existe
        let formattedNumber = null;
        if (order.orderNumber !== undefined && order.orderNumber !== null) {
            formattedNumber = typeof order.orderNumber === 'number' 
                ? order.orderNumber.toString().padStart(8, '0')
                : order.orderNumber;
        }
        
        // Si no tiene orderNumber, usar los últimos 6 dígitos del _id como fallback
        const fallbackNumber = order._id ? order._id.toString().slice(-6) : 'N/A';
        const finalOrderNumber = formattedNumber || fallbackNumber;
        
        return {
            ...order,
            orderNumber: finalOrderNumber,
            displayOrderNumber: finalOrderNumber,
            storeId: storeId, // Asegurar que storeId esté presente
            // Mantener store original para compatibilidad
            store: order.store || (storeId ? new mongoose.Types.ObjectId(storeId) : null)
        };
    } catch (error) {
        console.error('Error al obtener pedido:', error);
        return null;
    }
}

/**
 * Obtiene todos los pedidos pendientes de un usuario
 * Busca de forma flexible por userWhatsAppId (con o sin @c.us) y por teléfono
 * También busca pedidos creados desde el catálogo web (estructura customer.phone)
 */
export async function getAllPendingOrders(userId) {
    try {
        await getDatabaseConnection();
        const db = mongoose.connection.db;
        
        // Normalizar userId: quitar @c.us si existe
        const normalizedUserId = userId.includes('@') ? userId.split('@')[0] : userId;
        
        // Extraer número de teléfono (últimos 10 dígitos)
        const digits = normalizedUserId.replace(/\D/g, '');
        const phoneNumber = digits.length >= 10 ? digits.slice(-10) : null;
        
        console.log('[getAllPendingOrders] Buscando pedidos pendientes', {
            userId,
            normalizedUserId,
            phoneNumber,
            digits
        });
        
        // Construir query flexible que busque en ambas estructuras:
        // 1. Estructura antigua del bot: userWhatsAppId, customerInfo.phone
        // 2. Estructura nueva del backend: customer.phone (pedidos del catálogo web)
        const query = {
            status: 'pending',
            $or: [
                // Buscar por userWhatsAppId (pedidos antiguos del bot)
                { userWhatsAppId: normalizedUserId },
                { userWhatsAppId: `${normalizedUserId}@c.us` },
                { userWhatsAppId: userId } // También el formato original
            ]
        };
        
        // Si tenemos número de teléfono, buscar también por teléfono del cliente
        // en ambas estructuras: customerInfo.phone (antigua) y customer.phone (nueva)
        if (phoneNumber) {
            // Estructura antigua: customerInfo.phone
            query.$or.push(
                { 'customerInfo.phone': { $regex: new RegExp(phoneNumber + '$') } },
                { 'customerInfo.phone': phoneNumber },
                { 'customerInfo.phone': `52${phoneNumber}` },
                { 'customerInfo.phone': `521${phoneNumber}` }
            );
            
            // Estructura nueva del backend: customer.phone (pedidos del catálogo web)
            query.$or.push(
                { 'customer.phone': { $regex: new RegExp(phoneNumber + '$') } },
                { 'customer.phone': phoneNumber },
                { 'customer.phone': `52${phoneNumber}` },
                { 'customer.phone': `521${phoneNumber}` },
                { 'customer.phone': `+52${phoneNumber}` },
                { 'customer.phone': `+521${phoneNumber}` }
            );
        }
        
        console.log('[getAllPendingOrders] Query:', JSON.stringify(query, null, 2));
        
        const orders = await db.collection('orders')
            .find(query)
            .sort({ createdAt: -1 })
            .toArray();
        
        // Asegurar que todos los pedidos tengan orderNumber formateado y storeId normalizado
        const ordersWithFormattedNumber = orders.map(order => {
            // Extraer storeId de múltiples fuentes posibles
            let storeId = null;
            if (order.storeId) {
                // Estructura antigua: storeId como string o ObjectId
                storeId = typeof order.storeId === 'string' ? order.storeId : order.storeId.toString();
            } else if (order.store) {
                // Estructura nueva del backend: store como ObjectId o objeto poblado
                if (typeof order.store === 'string') {
                    storeId = order.store;
                } else if (order.store._id) {
                    storeId = typeof order.store._id === 'string' 
                        ? order.store._id 
                        : order.store._id.toString();
                } else if (order.store.toString) {
                    storeId = order.store.toString();
                }
            }
            
            // Si el pedido tiene orderNumber, formatearlo como string de 8 dígitos
            let formattedNumber = null;
            if (order.orderNumber !== undefined && order.orderNumber !== null) {
                // Si es número, formatearlo; si ya es string, usarlo tal cual
                formattedNumber = typeof order.orderNumber === 'number' 
                    ? order.orderNumber.toString().padStart(8, '0')
                    : order.orderNumber;
            }
            
            // Si no tiene orderNumber, usar los últimos 6 dígitos del _id como fallback
            const fallbackNumber = order._id ? order._id.toString().slice(-6) : 'N/A';
            const finalOrderNumber = formattedNumber || fallbackNumber;
            
            return {
                ...order,
                orderNumber: finalOrderNumber,
                displayOrderNumber: finalOrderNumber,
                storeId: storeId, // Asegurar que storeId esté presente y normalizado
                // Mantener store original para compatibilidad
                store: order.store || (storeId ? new mongoose.Types.ObjectId(storeId) : null)
            };
        });
        
        console.log('[getAllPendingOrders] Resultado:', {
            found: ordersWithFormattedNumber.length,
            orderNumbers: ordersWithFormattedNumber.map(o => o.orderNumber || o.displayOrderNumber)
        });
        
        return ordersWithFormattedNumber;
    } catch (error) {
        console.error('Error al obtener pedidos pendientes:', error);
        return [];
    }
}

/**
 * Obtiene el último pedido pendiente de un usuario
 * Busca de forma flexible por userWhatsAppId (con o sin @c.us) y por teléfono
 */
export async function getLastPendingOrder(userId) {
    try {
        const orders = await getAllPendingOrders(userId);
        return orders.length > 0 ? orders[0] : null;
    } catch (error) {
        console.error('Error al obtener último pedido pendiente:', error);
        return null;
    }
}

/**
 * Guarda un comprobante de pago en un pedido
 */
export async function savePaymentReceipt(orderId, receiptData) {
    try {
        await getDatabaseConnection();
        const db = mongoose.connection.db;
        
        const result = await db.collection('orders').updateOne(
            { _id: new mongoose.Types.ObjectId(orderId) },
            { 
                $set: { 
                    paymentReceipt: receiptData,
                    paymentReceiptReceivedAt: new Date(),
                    updatedAt: new Date()
                }
            }
        );
        
        return result.modifiedCount > 0;
    } catch (error) {
        console.error('Error al guardar comprobante:', error);
        return false;
    }
}

/**
 * Confirma el pago de un pedido
 * Ahora usa updateOrderStatus para notificar automáticamente al cliente
 */
export async function confirmPayment(orderId) {
    // Usar updateOrderStatus para mantener consistencia y notificar automáticamente
    return await updateOrderStatus(orderId, 'confirmed', { notifyCustomer: true });
}

/**
 * Actualiza el estado de un pedido y notifica automáticamente al cliente
 * @param {string} orderId - ID del pedido
 * @param {string} newStatus - Nuevo estado (pending, confirmed, processing, delivered, cancelled)
 * @param {Object} options - Opciones adicionales
 * @param {boolean} options.notifyCustomer - Si notificar al cliente (default: true)
 * @returns {Object|null} Pedido actualizado o null si falla
 */
export async function updateOrderStatus(orderId, newStatus, options = {}) {
    const { notifyCustomer = true } = options;
    
    try {
        await getDatabaseConnection();
        const db = mongoose.connection.db;
        
        // Validar que el estado sea válido
        const validStatuses = ['pending', 'confirmed', 'processing', 'delivered', 'cancelled'];
        if (!validStatuses.includes(newStatus)) {
            console.error('Estado inválido:', newStatus);
            return null;
        }
        
        // Preparar campos adicionales según el estado
        const updateFields = {
            status: newStatus,
            updatedAt: new Date()
        };
        
        if (newStatus === 'confirmed') {
            updateFields.paymentConfirmedAt = new Date();
        } else if (newStatus === 'processing') {
            updateFields.processingStartedAt = new Date();
        } else if (newStatus === 'delivered') {
            updateFields.deliveredAt = new Date();
        } else if (newStatus === 'cancelled') {
            updateFields.cancelledAt = new Date();
        }
        
        const result = await db.collection('orders').updateOne(
            { _id: new mongoose.Types.ObjectId(orderId) },
            { $set: updateFields }
        );
        
        if (result.modifiedCount > 0) {
            // Obtener el pedido actualizado
            const order = await db.collection('orders').findOne({
                _id: new mongoose.Types.ObjectId(orderId)
            });
            
            // Notificar al cliente automáticamente si está habilitado
            if (notifyCustomer && order) {
                try {
                    // Importar dinámicamente para evitar dependencias circulares
                    const { notifyCustomerAboutStatusChange } = await import('./orderNotifications.js');
                    await notifyCustomerAboutStatusChange(order, newStatus);
                } catch (notifyError) {
                    // No fallar si la notificación falla, solo loguear
                    console.error('Error notificando al cliente (no crítico):', notifyError.message);
                }
            }
            
            return order;
        }
        
        return null;
    } catch (error) {
        console.error('Error al actualizar estado del pedido:', error);
        return null;
    }
}

















