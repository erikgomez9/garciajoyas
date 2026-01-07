// Utilidades para validar datos del cliente
/**
 * Valida y extrae información del cliente de un mensaje
 */
export function parseCustomerInfo(message) {
    const text = message.trim();
    
    // Patrones para extraer información
    const patterns = {
        name: [
            /nombre[:\s]+(.+?)(?:\n|teléfono|telefono|dirección|direccion|$)/i,
            /^(.+?)(?:\s+teléfono|telefono|dirección|direccion|\n)/i,
            /^(.+?)$/i // Si solo hay una línea, asumir que es el nombre
        ],
        phone: [
            /teléfono|telefono|whatsapp|celular|cel[:\s]+(.+?)(?:\n|dirección|direccion|$)/i,
            /(\+?\d{10,15})/g // Buscar números de teléfono
        ],
        address: [
            /dirección|direccion|domicilio|domicilio[:\s]+(.+?)$/i,
            /(.+?)(?:\s+notas|observaciones|$)/i
        ],
        notes: [
            /notas|observaciones|comentarios|comentario[:\s]+(.+?)$/i
        ]
    };
    
    const info = {
        name: null,
        phone: null,
        address: null,
        notes: null,
        isValid: false,
        errors: []
    };
    
    // Extraer nombre
    for (const pattern of patterns.name) {
        const match = text.match(pattern);
        if (match && match[1]) {
            info.name = match[1].trim();
            break;
        }
    }
    
    // Extraer teléfono
    for (const pattern of patterns.phone) {
        const match = text.match(pattern);
        if (match) {
            const phone = match[1] ? match[1].trim() : match[0].trim();
            // Limpiar teléfono (solo números)
            const cleaned = phone.replace(/\D/g, '');
            if (cleaned.length >= 10) {
                info.phone = cleaned;
                break;
            }
        }
    }
    
    // Extraer dirección
    for (const pattern of patterns.address) {
        const match = text.match(pattern);
        if (match && match[1]) {
            info.address = match[1].trim();
            break;
        }
    }
    
    // Extraer notas
    for (const pattern of patterns.notes) {
        const match = text.match(pattern);
        if (match && match[1]) {
            info.notes = match[1].trim();
            break;
        }
    }
    
    // Si no se encontró dirección, intentar extraer del texto completo
    if (!info.address && info.name && info.phone) {
        // Remover nombre y teléfono del texto, lo que queda podría ser la dirección
        let remaining = text
            .replace(new RegExp(info.name, 'i'), '')
            .replace(new RegExp(info.phone.replace(/\D/g, ''), 'g'), '')
            .replace(/nombre|teléfono|telefono|whatsapp|celular|cel/gi, '')
            .trim();
        
        if (remaining.length > 10) {
            info.address = remaining;
        }
    }
    
    // Validar campos
    if (!info.name || info.name.length < 3) {
        info.errors.push('El nombre debe tener al menos 3 caracteres');
    }
    
    if (!info.phone || info.phone.length < 10) {
        info.errors.push('El teléfono debe tener al menos 10 dígitos');
    }
    
    if (!info.address || info.address.length < 10) {
        info.errors.push('La dirección debe tener al menos 10 caracteres');
    }
    
    info.isValid = info.errors.length === 0;
    
    return info;
}

/**
 * Valida formato de teléfono
 */
export function validatePhone(phone) {
    const cleaned = phone.replace(/\D/g, '');
    return cleaned.length >= 10 && cleaned.length <= 15;
}

/**
 * Formatea teléfono para WhatsApp
 */
export function formatPhoneForWhatsApp(phone, countryCode = '52') {
    const cleaned = phone.replace(/\D/g, '');
    if (cleaned.length <= 10) {
        return countryCode + cleaned;
    }
    return cleaned;
}

/**
 * Valida formato de email (opcional)
 */
export function validateEmail(email) {
    if (!email) return true; // Email es opcional
    const pattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return pattern.test(email);
}

/**
 * Sanitiza texto para prevenir inyección
 */
export function sanitizeText(text) {
    if (!text) return '';
    return String(text)
        .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
        .replace(/javascript:/gi, '')
        .replace(/on\w+\s*=/gi, '')
        .trim();
}
















