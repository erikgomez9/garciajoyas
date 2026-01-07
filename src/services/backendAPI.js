/**
 * Servicio para comunicarse con el backend externo
 * El bot NO debe guardar pedidos directamente en MongoDB,
 * debe enviarlos al backend vía HTTP POST
 */

import axios from 'axios';

// URL del backend externo (configurable vía variable de entorno)
const BACKEND_API_URL = process.env.BACKEND_API_URL || 'http://localhost:3000';

/**
 * Crea un pedido enviándolo al backend externo
 * @param {string} storeId - ID de la tienda
 * @param {Object} customerInfo - Información del cliente (name, phone, address, notes, email)
 * @param {Array} items - Array de items del pedido
 * @param {number} total - Total del pedido
 * @param {string} source - Fuente del pedido (ej: 'whatsapp', 'web_catalog')
 * @param {string} userId - ID de WhatsApp del usuario (opcional)
 * @returns {Promise<Object>} Respuesta del backend con el pedido creado
 */
export async function createOrderInBackend(storeId, customerInfo, items, total, source = 'whatsapp', userId = null) {
    try {
        // Calcular subtotal si no viene en los items
        const subtotal = items.reduce((sum, item) => {
            const itemSubtotal = item.subtotal || (item.unitPrice || item.price || 0) * (item.quantity || 1);
            return sum + itemSubtotal;
        }, 0);

        // Estructurar items según formato esperado por el backend
        // El backend acepta jewelryId o productId (mapea automáticamente)
        const formattedItems = items.map(item => ({
            jewelryId: item.jewelryId || item.productId || item.id, // Prioridad: jewelryId > productId > id
            quantity: item.quantity || 1,
            unitPrice: item.unitPrice || item.price || 0,
            subtotal: item.subtotal || ((item.unitPrice || item.price || 0) * (item.quantity || 1))
        }));

        // Preparar payload según formato de la guía completa
        // El backend acepta 'customer' o 'customerInfo' (mapea automáticamente)
        // Pero según la guía, el formato estándar es 'customer'
        const payload = {
            // REQUERIDO: ID de la tienda (string, el sistema lo convierte a ObjectId)
            storeId: storeId,
            
            // REQUERIDO: Información del cliente (usar 'customer' según guía, pero también acepta 'customerInfo')
            customer: {
                name: customerInfo?.name || '',
                phone: customerInfo?.phone || '',
                email: customerInfo?.email || '',
                address: customerInfo?.address || ''
            },
            
            // REQUERIDO: Array de productos/joyas
            items: formattedItems,
            
            // REQUERIDO: Totales
            subtotal: subtotal,
            total: total,
            
            // OPCIONAL: Estado (default: "pending")
            status: 'pending',
            
            // OPCIONAL: Identificar que viene del bot
            source: source || 'whatsapp',
            
            // OPCIONAL: Notas adicionales
            notes: customerInfo?.notes ? `Pedido desde ${source}. ${customerInfo.notes}` : `Pedido desde ${source}`
        };

        // Si userId está disponible, agregarlo (para notificaciones)
        if (userId) {
            payload.userId = userId;
            payload.userWhatsAppId = userId;
        }

        console.log('📤 Enviando pedido al backend externo:', {
            url: `${BACKEND_API_URL}/api/orders`,
            storeId,
            subtotal,
            total,
            itemsCount: formattedItems.length,
            source
        });

        const response = await axios.post(`${BACKEND_API_URL}/api/orders`, payload, {
            headers: {
                'Content-Type': 'application/json'
            },
            timeout: 10000 // 10 segundos de timeout
        });

        // La respuesta puede venir en dos formatos:
        // 1. response.data.success = true, response.data.data = {...}
        // 2. response.data directamente con _id, orderNumber, etc.
        const responseData = response.data?.data || response.data;
        const orderData = responseData || response.data;

        if (response.status === 201 || (response.data && (response.data.success === true || responseData))) {
            const orderId = orderData._id || orderData.id;
            const orderNumber = orderData.orderNumber;
            
            console.log('✅ Pedido creado exitosamente en backend:', {
                orderId: orderId?.toString(),
                orderNumber: orderNumber,
                storeId: storeId
            });
            
            return {
                success: true,
                _id: orderId,
                orderId: orderId?.toString(),
                orderNumber: orderNumber,
                storeId: storeId,
                ...orderData
            };
        } else {
            const errorMessage = response.data?.message || 'El backend rechazó el pedido';
            throw new Error(errorMessage);
        }
    } catch (error) {
        console.error('❌ Error enviando pedido al backend:', {
            message: error.message,
            status: error.response?.status,
            data: error.response?.data
        });

        if (error.response) {
            // El backend respondió con un error
            throw new Error(`Error del backend (${error.response.status}): ${error.response.data?.message || error.message}`);
        } else if (error.code === 'ECONNREFUSED') {
            // No se puede conectar al backend
            throw new Error(`No se puede conectar al backend en ${BACKEND_API_URL}. Verifica que el servidor esté corriendo.`);
        } else if (error.code === 'ETIMEDOUT') {
            // Timeout
            throw new Error('El backend tardó demasiado en responder. Intenta nuevamente.');
        } else {
            // Otro error
            throw new Error(`Error de comunicación con el backend: ${error.message}`);
        }
    }
}



