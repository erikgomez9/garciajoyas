// Sistema de Botones Interactivos para WhatsApp
// Reemplaza los menús de texto con botones clickeables

import pkg from 'whatsapp-web.js';
const { MessageMedia, Buttons, List, Location } = pkg;

/**
 * Crea un menú de tiendas con Lista clickeable (funciona en Web.js)
 */
export async function createStoreButtonsMenu(stores, message, client, from) {
    const sections = [{
        title: "Tiendas disponibles",
        rows: stores.map(store => ({
            id: `store_${store.id}`,
            title: `${store.name}`,
            description: `📍 ${store.address}\n📱 ${store.phone}`
        }))
    }];
    
    try {
        // Usar client.sendMessage en lugar de message.reply
        const listMessage = await client.sendMessage(from, "", {
            sections: sections,
            title: "Nuestras Tiendas",
            footer: "Elige tu tienda favorita"
        });
        return listMessage;
    } catch (error) {
        console.error('Error creando lista de tiendas:', error);
        // Fallback a texto
        return await message.reply("❌ Error al crear menú. Por favor, intenta de nuevo.");
    }
}

/**
 * Crea un menú de categorías con Lista clickeable
 */
export async function createCategoryButtonsMenu(categories, storeName, message) {
    return await createCategoryListMenu(categories, storeName, message);
}

/**
 * Crea un menú de categorías con Lista (soporta más opciones)
 */
export async function createCategoryListMenu(categories, storeName, message) {
    const sections = [{
        title: "Categorías",
        rows: categories.map(cat => ({
            id: `category_${cat.id}`,
            title: `${cat.emoji} ${cat.name}`,
            description: `${cat.count} productos disponibles`
        }))
    }];
    
    try {
        const listMessage = await message.reply("Selecciona una categoría:", {
            sections: sections,
            title: "Nuestras Categorías",
            footer: "Elige una categoría para ver productos"
        });
        return listMessage;
    } catch (error) {
        console.error('Error creando lista:', error);
        return null;
    }
}

/**
 * Crea un menú de productos con Lista
 */
export async function createProductListMenu(products, categoryName, storeName, message) {
    const sections = [{
        title: "Productos disponibles",
        rows: products.slice(0, 10).map((product, index) => ({
            id: `product_${product._id}`,
            title: product.name,
            description: `💰 $${product.individualPrice} | Stock: ${product.stock}`
        }))
    }];
    
    try {
        const listMessage = await message.reply(
            `📦 ${categoryName}\n🏪 ${storeName}\n\nSelecciona un producto:`,
            {
                sections: sections,
                title: categoryName,
                footer: "Elige un producto para ver detalles"
            }
        );
        return listMessage;
    } catch (error) {
        console.error('Error creando lista de productos:', error);
        return null;
    }
}

/**
 * Crea menú de opciones del producto
 */
export async function createProductOptionsButtons(product, message) {
    const text = `📄 ${product.name}\n\n` +
                 `💎 ${product.material}\n` +
                 `💰 $${product.individualPrice}\n` +
                 `✅ Stock: ${product.stock}\n\n` +
                 `¿Qué deseas hacer?`;
    
    const buttons = [
        { body: "➕ Agregar 1", id: `add_1_${product._id}` },
        { body: "➕ Agregar 2", id: `add_2_${product._id}` },
        { body: "🔙 Volver", id: "back_to_products" }
    ];
    
    try {
        const buttonMessage = await message.reply(text, {
            buttons: buttons,
            title: product.name,
            footer: "Selecciona una opción"
        });
        return buttonMessage;
    } catch (error) {
        console.error('Error creando opciones:', error);
        return null;
    }
}

/**
 * Crea menú del carrito con botones de acción
 */
export async function createCartActionButtons(cart, total, message) {
    let text = `🛒 Tu Carrito\n\n`;
    
    cart.forEach((item, index) => {
        text += `${index + 1}. ${item.productName}\n`;
        text += `   $${item.unitPrice} x ${item.quantity} = $${item.subtotal}\n\n`;
    });
    
    text += `💰 Total: $${total.toFixed(2)}\n\n¿Qué deseas hacer?`;
    
    const buttons = [
        { body: "✅ Confirmar Pedido", id: "confirm_order" },
        { body: "🛍️ Seguir Comprando", id: "continue_shopping" },
        { body: "🗑️ Limpiar Carrito", id: "clear_cart" }
    ];
    
    try {
        const buttonMessage = await message.reply(text, {
            buttons: buttons,
            title: "Carrito",
            footer: "Elige una acción"
        });
        return buttonMessage;
    } catch (error) {
        console.error('Error creando botones del carrito:', error);
        return null;
    }
}

/**
 * Quick Reply Buttons (flotantes al final del mensaje)
 * Más moderno que los botones tradicionales
 */
export async function createQuickReplyButtons(options, message, text) {
    const buttons = options.map((option, index) => ({
        id: option.id,
        displayText: option.label
    }));
    
    try {
        await message.reply(text, {
            quickReplyButtons: buttons
        });
    } catch (error) {
        console.error('Error con quick reply:', error);
        // Fallback
        await message.reply(text);
    }
}

/**
 * Procesa clicks en botones y retorna el ID
 * Se integra en el handleMessage principal
 */
export function processButtonClick(buttonId) {
    // Ejemplos:
    // store_5f7a3b2c1a2b3c4d5e6f7a8b
    // category_anillos
    // product_507f1f77bcf86cd799439011
    // add_1_507f1f77bcf86cd799439011
    // confirm_order
    // continue_shopping
    
    if (buttonId.startsWith('store_')) {
        return {
            type: 'store_selection',
            storeId: buttonId.replace('store_', '')
        };
    }
    
    if (buttonId.startsWith('category_')) {
        return {
            type: 'category_selection',
            categoryId: buttonId.replace('category_', '')
        };
    }
    
    if (buttonId.startsWith('product_')) {
        return {
            type: 'product_selection',
            productId: buttonId.replace('product_', '')
        };
    }
    
    if (buttonId.startsWith('add_')) {
        const parts = buttonId.split('_');
        return {
            type: 'add_to_cart',
            quantity: parseInt(parts[1]),
            productId: parts.slice(2).join('_')
        };
    }
    
    if (buttonId.startsWith('order_detail_')) {
        // order_detail_123 o order_detail_507f1f77bcf86cd799439011
        const orderId = buttonId.replace('order_detail_', '');
        return {
            type: 'order_details',
            orderId: orderId,
            orderNumber: parseInt(orderId) || null
        };
    }
    
    if (buttonId.startsWith('pay_order_')) {
        const orderId = buttonId.replace('pay_order_', '');
        return {
            type: 'pay_order',
            orderId: orderId
        };
    }
    
    if (buttonId.startsWith('edit_order_')) {
        const orderId = buttonId.replace('edit_order_', '');
        return {
            type: 'edit_order',
            orderId: orderId
        };
    }
    
    switch(buttonId) {
        case 'cart_finalize':
            return { type: 'finalize_order' };
        case 'cart_edit':
            return { type: 'edit_cart' };
        case 'cart_clear':
            return { type: 'clear_cart' };
        case 'confirm_order':
            return { type: 'finalize_order' };
        case 'continue_shopping':
            return { type: 'continue_shopping' };
        case 'clear_cart':
            return { type: 'clear_cart' };
        case 'back_to_products':
            return { type: 'back_to_products' };
        default:
            return { type: 'unknown', buttonId };
    }
}

/**
 * Crea una lista del catálogo completo de la tienda
 */
export async function createCatalogListMenu(products, storeName, message, client, from) {
    if (!products || products.length === 0) {
        return await message.reply(`❌ No hay productos disponibles en ${storeName}`);
    }
    
    // Agrupar productos en secciones por categoría (máximo 10 por sección)
    const byCategory = {};
    products.forEach(product => {
        const category = product.category || 'Otros';
        if (!byCategory[category]) {
            byCategory[category] = [];
        }
        byCategory[category].push(product);
    });
    
    // Crear las secciones
    const sections = [];
    
    for (const [category, categoryProducts] of Object.entries(byCategory)) {
        sections.push({
            title: category,
            rows: categoryProducts.slice(0, 10).map(product => ({
                id: `product_${product._id}`,
                title: product.nombre || product.name,
                description: `💰 $${product.precio || product.price} | Stock: ${product.stock || 'Disponible'}`
            }))
        });
    }
    
    try {
        // Usar client.sendMessage en lugar de message.reply
        const listMessage = await client.sendMessage(from, "", {
            sections: sections,
            title: `📚 Catálogo - ${storeName}`,
            footer: "Haz clic para ver detalles"
        });
        return listMessage;
    } catch (error) {
        console.error('Error creando lista de catálogo:', error);
        return null;
    }
}
