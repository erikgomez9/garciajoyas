// Manejo del carrito de compras
import { getUserSession, updateUserSession } from '../session/sessionManager.js';
import { getProductById } from '../catalog/catalogService.js';
import { logger } from '../utils/logger.js';

/**
 * Agrega un producto al carrito
 */
export async function addToCart(userId, productId, quantity = 1) {
    const session = await getUserSession(userId);
    
    // Validar cantidad
    if (quantity < 1 || quantity > 100) {
        return {
            success: false,
            message: '❌ La cantidad debe estar entre 1 y 100.'
        };
    }
    
    // Obtener información del producto
    const product = await getProductById(productId);
    
    if (!product) {
        logger.warn('Producto no encontrado', { userId, productId });
        return {
            success: false,
            message: '❌ No se encontró el producto.'
        };
    }
    
    // Verificar stock
    if (product.stock !== undefined && product.stock < quantity) {
        return {
            success: false,
            message: `❌ No hay suficiente stock. Disponible: ${product.stock}`
        };
    }
    
    // Verificar si el producto ya está en el carrito
    const existingItemIndex = session.cart.findIndex(
        item => item.productId === productId
    );
    
    const price = product.individualPrice || product.price || 0;
    const subtotal = price * quantity;
    
    if (existingItemIndex >= 0) {
        // Actualizar cantidad
        const newQuantity = session.cart[existingItemIndex].quantity + quantity;
        
        // Verificar stock total
        if (product.stock !== undefined && product.stock < newQuantity) {
            return {
                success: false,
                message: `❌ No hay suficiente stock. Ya tienes ${session.cart[existingItemIndex].quantity} en el carrito y solo hay ${product.stock} disponibles.`
            };
        }
        
        session.cart[existingItemIndex].quantity = newQuantity;
        session.cart[existingItemIndex].subtotal = newQuantity * price;
    } else {
        // Agregar nuevo item
        session.cart.push({
            productId: productId,
            productName: product.name || 'Producto',
            sku: product.sku,
            quantity: quantity,
            unitPrice: price,
            subtotal: subtotal
        });
    }
    
    await updateUserSession(userId, { cart: session.cart });
    
    logger.info('Producto agregado al carrito', { userId, productId, quantity });
    
    return {
        success: true,
        message: `✅ Agregado al carrito: *${product.name}*\n` +
                `Cantidad: ${existingItemIndex >= 0 ? session.cart[existingItemIndex].quantity : quantity}\n` +
                `Precio: $${price.toFixed(2)}\n` +
                `Subtotal: $${(existingItemIndex >= 0 ? session.cart[existingItemIndex].subtotal : subtotal).toFixed(2)}`,
        cart: session.cart
    };
}

/**
 * Obtiene el carrito del usuario
 */
export async function getCart(userId) {
    const session = await getUserSession(userId);
    return session.cart || [];
}

/**
 * Formatea el carrito para mostrar
 */
export function formatCart(cart) {
    if (!cart || cart.length === 0) {
        return {
            text: '🛒 Tu carrito está vacío.\n\n' +
                  '💡 Para agregar productos, escribe el número del producto del catálogo.\n' +
                  'Ejemplo: "agregar 1" o "quiero el 3"',
            total: 0
        };
    }
    
    let text = '🛒 *Tu Carrito de Compras*\n\n';
    text += '━━━━━━━━━━━━━━━━━━━━\n\n';
    
    let total = 0;
    cart.forEach((item, index) => {
        text += `${index + 1}. *${item.productName}*\n`;
        text += `   Cantidad: ${item.quantity}\n`;
        text += `   Precio unitario: $${item.unitPrice}\n`;
        text += `   Subtotal: $${item.subtotal}\n\n`;
        total += item.subtotal;
    });
    
    text += '━━━━━━━━━━━━━━━━━━━━\n\n';
    text += `💰 *Total: $${total.toFixed(2)}*\n\n`;
    text += '💡 Comandos:\n';
    text += '• "finalizar pedido" - Para completar tu pedido\n';
    text += '• "vaciar carrito" - Para limpiar el carrito\n';
    text += '• "eliminar [número]" - Para quitar un producto';
    
    return {
        text,
        total: total
    };
}

/**
 * Vacía el carrito
 */
export async function clearCart(userId) {
    await updateUserSession(userId, { cart: [] });
    logger.info('Carrito vaciado', { userId });
    return {
        success: true,
        message: '🗑️ Carrito vaciado correctamente.'
    };
}

/**
 * Elimina un item del carrito
 */
export async function removeFromCart(userId, itemIndex) {
    const session = await getUserSession(userId);
    
    if (itemIndex < 1 || itemIndex > (session.cart?.length || 0)) {
        return {
            success: false,
            message: `❌ Número inválido. El carrito tiene ${session.cart?.length || 0} productos.`
        };
    }
    
    const removedItem = session.cart[itemIndex - 1];
    session.cart.splice(itemIndex - 1, 1);
    
    await updateUserSession(userId, { cart: session.cart });
    
    logger.info('Producto eliminado del carrito', { userId, productName: removedItem.productName });
    
    return {
        success: true,
        message: `✅ Eliminado: *${removedItem.productName}*`,
        cart: session.cart
    };
}

/**
 * Modifica la cantidad de un producto en el carrito
 */
export async function updateCartItemQuantity(userId, itemIndex, newQuantity) {
    const session = await getUserSession(userId);
    
    if (itemIndex < 1 || itemIndex > (session.cart?.length || 0)) {
        return {
            success: false,
            message: `❌ Número inválido. El carrito tiene ${session.cart?.length || 0} productos.`
        };
    }
    
    if (newQuantity < 1) {
        return removeFromCart(userId, itemIndex);
    }
    
    if (newQuantity > 100) {
        return {
            success: false,
            message: '❌ La cantidad máxima es 100.'
        };
    }
    
    const item = session.cart[itemIndex - 1];
    
    // Verificar stock si es necesario
    const product = await getProductById(item.productId);
    if (product && product.stock !== undefined && product.stock < newQuantity) {
        return {
            success: false,
            message: `❌ No hay suficiente stock. Disponible: ${product.stock}`
        };
    }
    
    item.quantity = newQuantity;
    item.subtotal = item.unitPrice * newQuantity;
    
    await updateUserSession(userId, { cart: session.cart });
    
    logger.info('Cantidad actualizada en carrito', { userId, productName: item.productName, newQuantity });
    
    return {
        success: true,
        message: `✅ Cantidad actualizada: *${item.productName}* x${newQuantity}`,
        cart: session.cart
    };
}

/**
 * Guarda el catálogo actual en la sesión
 */
export async function saveCurrentCatalog(userId, catalog) {
    await updateUserSession(userId, { currentCatalog: catalog });
}

/**
 * Obtiene el catálogo actual
 */
export async function getCurrentCatalog(userId) {
    const session = await getUserSession(userId);
    return session.currentCatalog || [];
}





















