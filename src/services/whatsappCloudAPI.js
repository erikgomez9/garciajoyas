/**
 * Servicio para enviar mensajes de WhatsApp usando Meta Cloud API
 * Utiliza la API oficial de WhatsApp Business de Meta/Facebook
 * 
 * Requiere:
 * - WhatsApp Business Account
 * - Access Token
 * - Phone Number ID
 * - Business Account ID (opcional)
 */

import axios from 'axios';
import dotenv from 'dotenv';

dotenv.config();

const WHATSAPP_API_URL = process.env.WHATSAPP_API_URL || 'https://graph.facebook.com/v18.0';
const PHONE_NUMBER_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
const ACCESS_TOKEN = process.env.WHATSAPP_ACCESS_TOKEN;
const BUSINESS_ACCOUNT_ID = process.env.WHATSAPP_BUSINESS_ACCOUNT_ID;

/**
 * Normaliza un número de teléfono al formato internacional para WhatsApp
 * @param {string} phone - Número de teléfono
 * @returns {string} - Número normalizado (ej: 521234567890)
 */
function normalizePhoneNumber(phone) {
    // Remover caracteres no numéricos
    let normalized = String(phone).replace(/\D/g, '');
    
    // Si tiene 10 dígitos, asumir México (52)
    if (normalized.length === 10) {
        normalized = '52' + normalized;
    } else if (normalized.length === 11 && normalized.startsWith('1')) {
        // Si tiene 11 y empieza con 1, convertir a México
        normalized = '52' + normalized.substring(1);
    } else if (normalized.length === 13 && normalized.startsWith('521')) {
        // Ya tiene formato correcto pero con 1 extra
        normalized = '52' + normalized.substring(3);
    } else if (normalized.length === 12 && normalized.startsWith('52')) {
        // Ya tiene formato correcto
        normalized = normalized;
    }
    
    // Asegurar que el formato final sea correcto
    if (normalized.length >= 12) {
        return normalized;
    }
    
    return phone.replace(/\D/g, ''); // Retornar original si no se pudo normalizar
}

/**
 * Verifica si la API está configurada correctamente
 * @returns {boolean}
 */
export function isConfigured() {
    // Permitir deshabilitar Cloud API temporalmente usando variable de entorno
    if (process.env.DISABLE_CLOUD_API === 'true' || process.env.DISABLE_CLOUD_API === '1') {
        return false;
    }
    return !!(PHONE_NUMBER_ID && ACCESS_TOKEN);
}

/**
 * Envía un mensaje de texto usando Meta Cloud API
 * @param {string} to - Número de teléfono destino (con código de país, sin + ni @c.us)
 * @param {string} message - Mensaje a enviar
 * @returns {Promise<Object>} - Respuesta de la API
 */
export async function sendTextMessage(to, message) {
    if (!isConfigured()) {
        throw new Error('WhatsApp Cloud API no está configurada. Verifica las variables de entorno: WHATSAPP_PHONE_NUMBER_ID y WHATSAPP_ACCESS_TOKEN');
    }
    
    const normalizedTo = normalizePhoneNumber(to);
    const url = `${WHATSAPP_API_URL}/${PHONE_NUMBER_ID}/messages`;
    
    const payload = {
        messaging_product: 'whatsapp',
        to: normalizedTo,
        type: 'text',
        text: {
            preview_url: false,
            body: message
        }
    };
    
    try {
        const response = await axios.post(url, payload, {
            headers: {
                'Authorization': `Bearer ${ACCESS_TOKEN}`,
                'Content-Type': 'application/json'
            }
        });
        
        return {
            success: true,
            messageId: response.data.messages[0]?.id,
            to: normalizedTo,
            response: response.data
        };
    } catch (error) {
        const errorMessage = error.response?.data?.error?.message || error.message;
        const errorCode = error.response?.data?.error?.code;
        
        // Errores específicos que indican que la cuenta está bloqueada o tiene problemas
        if (errorCode === 131031 || errorMessage?.includes('locked') || errorMessage?.includes('Business Account locked')) {
            const lockedError = new Error(`Cuenta de WhatsApp Business bloqueada (Código: ${errorCode}). Revisa Meta Business Suite para desbloquearla.`);
            lockedError.code = errorCode;
            lockedError.isAccountLocked = true;
            throw lockedError;
        }
        
        throw new Error(`Error enviando mensaje vía WhatsApp Cloud API: ${errorMessage} (Código: ${errorCode})`);
    }
}

/**
 * Envía un mensaje con imagen usando Meta Cloud API
 * @param {string} to - Número de teléfono destino
 * @param {string} imageUrl - URL de la imagen (debe ser accesible públicamente)
 * @param {string} caption - Texto descriptivo de la imagen
 * @returns {Promise<Object>} - Respuesta de la API
 */
export async function sendImageMessage(to, imageUrl, caption = '') {
    if (!isConfigured()) {
        throw new Error('WhatsApp Cloud API no está configurada');
    }
    
    const normalizedTo = normalizePhoneNumber(to);
    const url = `${WHATSAPP_API_URL}/${PHONE_NUMBER_ID}/messages`;
    
    const payload = {
        messaging_product: 'whatsapp',
        to: normalizedTo,
        type: 'image',
        image: {
            link: imageUrl,
            caption: caption
        }
    };
    
    try {
        const response = await axios.post(url, payload, {
            headers: {
                'Authorization': `Bearer ${ACCESS_TOKEN}`,
                'Content-Type': 'application/json'
            }
        });
        
        return {
            success: true,
            messageId: response.data.messages[0]?.id,
            to: normalizedTo,
            response: response.data
        };
    } catch (error) {
        const errorMessage = error.response?.data?.error?.message || error.message;
        throw new Error(`Error enviando imagen vía WhatsApp Cloud API: ${errorMessage}`);
    }
}

/**
 * Envía una imagen desde buffer/base64 (primero sube a un servidor temporal)
 * NOTA: Meta Cloud API requiere URLs públicas, no puede enviar directamente desde buffer
 * Esta función es un helper que primero necesitaría subir la imagen
 * @param {string} to - Número de teléfono destino
 * @param {Buffer|string} imageData - Datos de la imagen (buffer o base64)
 * @param {string} mimetype - Tipo MIME de la imagen (ej: image/jpeg)
 * @param {string} caption - Texto descriptivo
 * @returns {Promise<Object>}
 */
export async function sendImageFromBuffer(to, imageData, mimetype = 'image/jpeg', caption = '') {
    // Meta Cloud API requiere URLs públicas, no puede enviar directamente desde buffer
    // Esta función sería útil si tienes un servidor para subir imágenes temporalmente
    // Por ahora, lanzamos un error informativo
    throw new Error('Meta Cloud API requiere URLs públicas para imágenes. Usa sendImageMessage con una URL pública o implementa un servicio de almacenamiento temporal.');
}

/**
 * Verifica el estado de la configuración
 * @returns {Object} - Estado de la configuración
 */
export function getConfigurationStatus() {
    return {
        configured: isConfigured(),
        hasPhoneNumberId: !!PHONE_NUMBER_ID,
        hasAccessToken: !!ACCESS_TOKEN,
        hasBusinessAccountId: !!BUSINESS_ACCOUNT_ID,
        apiUrl: WHATSAPP_API_URL
    };
}

