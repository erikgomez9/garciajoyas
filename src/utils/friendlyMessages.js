/**
 * Mensajes amigables y naturales para el bot
 * Hace que la conversación sea más fluida y cercana
 */

/**
 * Genera un saludo personalizado y amigable
 */
export function getGreeting() {
    const greetings = [
        '¡Hola! 👋 ¡Qué gusto tenerte aquí!',
        '¡Hola! 😊 ¡Bienvenido a nuestra tienda de joyería!',
        '¡Hola! 💎 ¡Estamos encantados de ayudarte!',
        '¡Hola! ✨ ¡Gracias por visitarnos!'
    ];
    return greetings[Math.floor(Math.random() * greetings.length)];
}

/**
 * Mensaje de bienvenida con información de tiendas
 */
export function buildFriendlyStoresInfo(stores) {
    let info = `${getGreeting()}\n\n`;
    info += `💎 *Tenemos ${stores.length} tienda${stores.length > 1 ? 's' : ''} disponible${stores.length > 1 ? 's' : ''}*\n\n`;
    info += `🏪 *Nuestras Tiendas:*\n\n`;
    
    stores.forEach((store, i) => {
        const address = store.address || 'Dirección no disponible';
        const phone = store.phone || 'Teléfono no disponible';
        info += `${i + 1}. *${store.name}*\n`;
        info += `   📍 ${address}\n`;
        info += `   📱 ${phone}\n\n`;
    });
    
    info += `👉 *¿Cómo puedes navegar?*\n`;
    info += `   • Toca el botón de una tienda 👆\n`;
    info += `   • O escribe el número (ej: "1")\n\n`;
    info += `💡 *Comandos rápidos:*\n`;
    info += `   1️⃣ Ver tiendas\n`;
    info += `   2️⃣ Ver catálogo\n`;
    info += `   3️⃣ Ver carrito\n`;
    info += `   4️⃣ Mis pedidos\n`;
    info += `   5️⃣ Datos de pago\n\n`;
    info += `🔄 Si necesitas cambiar de tienda, solo escribe "tiendas" o "menu"`;
    
    return info;
}

/**
 * Mensaje cuando se selecciona una tienda
 */
export function getStoreSelectedMessage(storeName, catalogUrl) {
    return `✅ *¡Perfecto! Seleccionaste ${storeName}*\n\n` +
           `📱 *Catálogo web:*\n${catalogUrl}\n\n` +
           `💡 *Puedes:*\n` +
           `   • Ver el catálogo completo en el enlace de arriba 🌐\n` +
           `   • O escribir "catálogo" para ver categorías aquí 💬\n\n` +
           `🔢 *Comandos rápidos:*\n` +
           `   1️⃣ Tiendas\n` +
           `   2️⃣ Catálogo\n` +
           `   3️⃣ Carrito\n` +
           `   4️⃣ Mis pedidos\n` +
           `   5️⃣ Datos de pago`;
}

/**
 * Mensaje cuando no hay tiendas
 */
export function getNoStoresMessage() {
    return `😔 Lo sentimos, no hay tiendas disponibles en este momento.\n\n` +
           `Por favor intenta más tarde o contáctanos directamente.`;
}

/**
 * Mensaje cuando no hay tienda seleccionada
 */
export function getNoStoreSelectedMessage() {
    return `🤔 Primero necesitas seleccionar una tienda.\n\n` +
           `👉 Escribe "tiendas" o responde con *1* para ver las tiendas disponibles.\n\n` +
           `O simplemente escribe "hola" para comenzar 😊`;
}

/**
 * Mensaje de carrito vacío
 */
export function getEmptyCartMessage() {
    return `🛒 Tu carrito está vacío.\n\n` +
           `💡 *¿Qué te gustaría hacer?*\n` +
           `   • Escribe "catálogo" para ver productos\n` +
           `   • O responde con *2* para ver el catálogo\n\n` +
           `¡Encuentra algo que te guste! ✨`;
}

/**
 * Mensaje cuando se agrega algo al carrito
 */
export function getItemAddedMessage(productName, quantity, total) {
    return `✅ *¡Agregado al carrito!*\n\n` +
           `🛍️ ${productName}\n` +
           `📦 Cantidad: ${quantity}\n` +
           `💰 Total en carrito: $${total.toFixed(2)}\n\n` +
           `💡 *¿Qué quieres hacer ahora?*\n` +
           `   • "carrito" - Ver mi carrito\n` +
           `   • "catálogo" - Seguir comprando\n` +
           `   • "comprar" - Finalizar pedido`;
}

/**
 * Mensaje de confirmación de pedido
 */
export function getOrderConfirmationMessage(cart, total) {
    let message = `🎉 *¡Excelente! Estás a un paso de completar tu pedido*\n\n`;
    message += `📋 *Resumen de tu compra:*\n\n`;
    
    cart.forEach((item, index) => {
        message += `${index + 1}. ${item.productName || item.name} x${item.quantity}\n`;
    });
    
    message += `\n💰 *Total: $${total.toFixed(2)}*\n\n`;
    message += `📝 *Ahora necesitamos algunos datos para la entrega:*\n\n`;
    message += `Por favor comparte:\n`;
    message += `• 👤 Tu nombre completo\n`;
    message += `• 📍 Dirección completa de entrega\n`;
    message += `• 📱 Teléfono de contacto\n`;
    message += `• 🏠 Referencias de ubicación (ej: "casa azul, portón negro")\n\n`;
    message += `💡 *Puedes enviarlo todo en un solo mensaje* o por partes, como prefieras.\n\n`;
    message += `Si cambias de opinión, escribe "cancelar" para volver.`;
    
    return message;
}

/**
 * Mensaje cuando se completa un pedido
 */
export function getOrderCompletedMessage(orderNumber) {
    return `🎉 *¡Pedido registrado exitosamente!*\n\n` +
           `📋 *Folio:* #${orderNumber}\n\n` +
           `✅ Tu pedido ha sido recibido y lo estamos procesando.\n\n` +
           `📱 Nos pondremos en contacto contigo pronto para confirmar los detalles y coordinar la entrega.\n\n` +
           `💡 *¿Qué puedes hacer ahora?*\n` +
           `   • "mis pedidos" - Ver tu historial\n` +
           `   • "catálogo" - Seguir comprando\n` +
           `   • "hola" - Volver al inicio`;
}

/**
 * Mensaje cuando no se entiende algo
 */
export function getUnrecognizedMessage() {
    return `🤔 No estoy seguro de lo que necesitas, pero puedo ayudarte.\n\n` +
           `💡 *Comandos disponibles:*\n\n` +
           `📝 *Por texto:*\n` +
           `   • "hola" - Ir al inicio\n` +
           `   • "tiendas" - Ver tiendas\n` +
           `   • "catálogo" - Ver productos\n` +
           `   • "buscar [producto]" - Buscar\n` +
           `   • "carrito" - Ver carrito\n` +
           `   • "mis pedidos" - Ver historial\n` +
           `   • "comprar" - Finalizar compra\n\n` +
           `🔢 *Por número:*\n` +
           `   1️⃣ Tiendas\n` +
           `   2️⃣ Catálogo\n` +
           `   3️⃣ Carrito\n` +
           `   4️⃣ Mis pedidos\n` +
           `   5️⃣ Datos de pago\n\n` +
           `💬 O simplemente haz clic en los botones que aparecen arriba 👆`;
}

/**
 * Mensaje cuando se cancela un pedido
 */
export function getOrderCancelledMessage() {
    return `✅ Pedido cancelado. No te preocupes, puedes intentarlo cuando quieras.\n\n` +
           `💡 *¿Qué te gustaría hacer?*\n` +
           `   • "carrito" - Ver tu carrito\n` +
           `   • "catálogo" - Ver productos\n` +
           `   • "tiendas" - Cambiar de tienda`;
}

/**
 * Mensaje cuando hay error en la información del cliente
 */
export function getInvalidCustomerInfoMessage(errors) {
    let message = `😅 Parece que falta algo en tu información.\n\n`;
    message += `❌ *Faltan estos datos:*\n\n`;
    errors.forEach(error => {
        message += `   • ${error}\n`;
    });
    message += `\n📝 *Puedes enviarlo así:*\n\n`;
    message += `Nombre: Tu nombre completo\n`;
    message += `Teléfono: 1234567890\n`;
    message += `Dirección: Tu dirección completa con referencia\n\n`;
    message += `💡 *Tip:* Puedes enviarlo todo en un solo mensaje o por partes.\n\n`;
    message += `Si prefieres cancelar, escribe "cancelar"`;
    
    return message;
}

/**
 * Mensaje cuando se vacía el carrito
 */
export function getCartClearedMessage() {
    return `🗑️ Carrito vaciado. Tu carrito está listo para nuevas compras.\n\n` +
           `💡 *¿Qué te gustaría hacer?*\n` +
           `   • "catálogo" - Ver productos\n` +
           `   • "tiendas" - Cambiar de tienda\n` +
           `   • "hola" - Volver al inicio`;
}

/**
 * Mensaje cuando no hay pedidos
 */
export function getNoOrdersMessage() {
    return `📋 Aún no tienes pedidos registrados.\n\n` +
           `💡 *¿Te gustaría hacer tu primer pedido?*\n` +
           `   • "catálogo" - Ver productos\n` +
           `   • "tiendas" - Ver tiendas disponibles\n\n` +
           `¡Estamos aquí para ayudarte! 😊`;
}

/**
 * Mensaje cuando se busca algo y no se encuentra
 */
export function getNoSearchResultsMessage(query) {
    return `🔍 No encontré productos que coincidan con "${query}".\n\n` +
           `💡 *Sugerencias:*\n` +
           `   • Intenta con otras palabras clave\n` +
           `   • Escribe "catálogo" para ver todos los productos\n` +
           `   • Busca por categoría (ej: "anillos", "collares")\n\n` +
           `Si necesitas ayuda, solo pregunta 😊`;
}

/**
 * Mensaje cuando se elimina un producto del carrito
 */
export function getItemRemovedMessage() {
    return `✅ Producto eliminado del carrito.\n\n` +
           `💡 Puedes seguir comprando o ver tu carrito actualizado.`;
}

/**
 * Mensaje de ayuda general
 */
export function getHelpMessage() {
    return `💬 *¡Estoy aquí para ayudarte!*\n\n` +
           `Puedes hacer lo siguiente:\n\n` +
           `🛍️ *Comprar:*\n` +
           `   • "catálogo" - Ver productos\n` +
           `   • "buscar [producto]" - Buscar algo específico\n` +
           `   • "carrito" - Ver tu carrito\n` +
           `   • "comprar" - Finalizar pedido\n\n` +
           `💳 *Pagar:*\n` +
           `   • "pagar" o "1" - Ver datos de transferencia (después de hacer pedido)\n` +
           `   • Envía foto de comprobante - Después de pagar, envía tu comprobante aquí\n\n` +
           `📋 *Consultar:*\n` +
           `   • "mis pedidos" - Ver historial\n` +
           `   • "pago" - Ver datos de pago\n\n` +
           `🔄 *Navegar:*\n` +
           `   • "tiendas" - Ver tiendas\n` +
           `   • "hola" - Volver al inicio\n\n` +
           `💡 También puedes usar los números 1-5 o hacer clic en los botones 👆`;
}

/**
 * Mensaje cuando se continúa comprando
 */
export function getContinueShoppingMessage(cartLength) {
    if (cartLength > 0) {
        return `✅ Perfecto, sigamos comprando.\n\n` +
               `🛒 Tienes ${cartLength} producto${cartLength > 1 ? 's' : ''} en tu carrito.\n\n` +
               `💡 *Puedes:*\n` +
               `   • "catálogo" - Ver más productos\n` +
               `   • "carrito" - Ver tu carrito\n` +
               `   • "comprar" - Finalizar cuando estés listo`;
    } else {
        return `🛒 Tu carrito está vacío.\n\n` +
               `💡 Escribe "catálogo" para ver productos y comenzar a comprar.`;
    }
}


