/**
 * Utilidad para solicitar activación de tiendas
 * Envía un mensaje a todas las tiendas pidiéndoles que respondan "hola"
 */

import { getDatabaseConnection } from '../database/connection.js';
import mongoose from 'mongoose';
import { sendTextMessage as sendWhatsAppCloudMessage, isConfigured as isCloudAPIConfigured } from '../services/whatsappCloudAPI.js';

const ACTIVATION_MESSAGE = `👋 ¡Hola! 

Este es un mensaje del sistema de pedidos. 

Para que puedas recibir notificaciones de pedidos nuevos y comprobantes de pago, por favor *responde "hola"* a este mensaje.

Solo necesitas hacerlo *una vez*. Después de eso, recibirás todas las notificaciones automáticamente.

¡Gracias! 🎉`;

/**
 * Normaliza un número de teléfono a formato WhatsApp
 */
function normalizePhoneNumber(phone) {
    if (!phone) return null;
    
    let digits = String(phone).replace(/\D/g, '');
    
    if (digits.length === 10) {
        return `52${digits}`;
    } else if (digits.length === 11 && digits.startsWith('1')) {
        return `52${digits.substring(1)}`;
    } else if (digits.length === 13 && digits.startsWith('521')) {
        return `52${digits.substring(2)}`;
    } else if (digits.length === 12 && digits.startsWith('52')) {
        return digits;
    }
    
    return null;
}

/**
 * Obtiene todas las tiendas activas
 */
async function getAllActiveStores() {
    try {
        await getDatabaseConnection();
        const db = mongoose.connection.db;
        
        const stores = await db.collection('stores').find({
            $or: [
                { isActive: true },
                { status: { $ne: 'inactive' } },
                { status: { $exists: false } }
            ]
        }).toArray();
        
        return stores.filter(store => store.phone);
    } catch (error) {
        console.error('❌ Error obteniendo tiendas para activación:', error);
        return [];
    }
}

/**
 * Solicita activación a todas las tiendas
 * @param {Client} client - Cliente de WhatsApp
 * @param {boolean} silent - Si es true, no muestra logs detallados
 * @returns {Promise<Object>} Resultado con tiendas exitosas y fallidas
 */
export async function requestStoreActivation(client, silent = false) {
    if (!client) {
        if (!silent) console.warn('⚠️  Cliente de WhatsApp no disponible para activación');
        return { success: [], failed: [] };
    }
    
    try {
        const stores = await getAllActiveStores();
        
        if (stores.length === 0) {
            if (!silent) console.log('ℹ️  No hay tiendas activas para activar');
            return { success: [], failed: [] };
        }
        
        if (!silent) {
            console.log(`📤 Enviando mensajes de activación a ${stores.length} tienda(s)...`);
        }
        
        const results = {
            success: [],
            failed: []
        };
        
        for (const store of stores) {
            const normalizedPhone = normalizePhoneNumber(store.phone);
            
            if (!normalizedPhone) {
                if (!silent) console.warn(`⚠️  ${store.name}: Número inválido (${store.phone})`);
                results.failed.push({
                    name: store.name,
                    phone: store.phone,
                    reason: 'invalid_phone'
                });
                continue;
            }
            
            const whatsappId = `${normalizedPhone}@c.us`;
            
            try {
                // SOLO usar Cloud API si está configurado
                // No intentar WhatsApp Web porque requiere conversaciones previas
                if (isCloudAPIConfigured()) {
                    try {
                        await sendWhatsAppCloudMessage(normalizedPhone, ACTIVATION_MESSAGE);
                        results.success.push({
                            name: store.name,
                            phone: normalizedPhone,
                            method: 'cloud_api'
                        });
                        if (!silent) {
                            console.log(`✅ ${store.name}: Mensaje enviado (Cloud API)`);
                        }
                        // Esperar un poco entre mensajes (Cloud API puede ser más rápido)
                        await new Promise(resolve => setTimeout(resolve, 1000));
                        continue;
                    } catch (cloudError) {
                        // Si Cloud API falla, registrar el error pero NO intentar WhatsApp Web
                        // porque WhatsApp Web requiere conversaciones previas que pueden no existir
                        results.failed.push({
                            name: store.name,
                            phone: normalizedPhone,
                            reason: `Cloud API: ${cloudError.message}`
                        });
                        if (!silent) {
                            console.warn(`❌ ${store.name}: Cloud API falló - ${cloudError.message}`);
                            console.warn(`   💡 Si las tiendas ya tienen conversaciones, esto es normal.`);
                            console.warn(`   💡 Las notificaciones funcionarán cuando lleguen pedidos.`);
                        }
                        continue;
                    }
                } else {
                    // Cloud API no está configurado
                    // NO intentar WhatsApp Web porque requiere conversaciones previas
                    // Si las tiendas ya tienen conversaciones, las notificaciones funcionarán automáticamente
                    if (!silent) {
                        console.log(`ℹ️  ${store.name}: Cloud API no configurado. Omitiendo activación.`);
                        console.log(`   💡 Si las tiendas ya tienen conversaciones, las notificaciones funcionarán automáticamente.`);
                    }
                    results.failed.push({
                        name: store.name,
                        phone: normalizedPhone,
                        reason: 'cloud_api_not_configured'
                    });
                    continue;
                }
            } catch (error) {
                results.failed.push({
                    name: store.name,
                    phone: normalizedPhone,
                    reason: error.message
                });
                if (!silent) {
                    console.warn(`❌ ${store.name}: ${error.message}`);
                }
            }
            
            // Esperar un poco entre mensajes (solo si no se usó continue)
            await new Promise(resolve => setTimeout(resolve, 2000));
        }
        
        if (!silent) {
            console.log(`\n📊 Activación completada: ${results.success.length} exitosas, ${results.failed.length} fallidas\n`);
        }
        
        return results;
    } catch (error) {
        console.error('❌ Error en requestStoreActivation:', error);
        return { success: [], failed: [] };
    }
}

