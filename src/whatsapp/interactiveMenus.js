// Sistema de menús interactivos para una mejor experiencia de usuario
import { getProductImages } from '../catalog/responseFormatter.js';

/**
 * Formatea un menú de categorías para una tienda
 * Muestra solo las categorías disponibles con contador de productos
 */
export function formatCategoryMenu(products, storeName) {
    console.log(`📋 Formateando menú de categorías para ${storeName}`);
    
    if (!products || products.length === 0) {
        return {
            text: `📋 *${storeName}*\n\n😔 No hay productos disponibles en este momento.`,
            categories: [],
            products: []
        };
    }
    
    // Agrupar productos por categoría
    const byCategory = {};
    products.forEach(product => {
        const category = product.category || 'Otros';
        if (!byCategory[category]) {
            byCategory[category] = [];
        }
        byCategory[category].push(product);
    });
    
    // Mapeo de categorías con emojis
    const categoryEmojis = {
        'ring': '💍',
        'necklace': '📿',
        'earrings': '👂',
        'pulseras': '📿',
        'cadena': '⛓️',
        'esclava': '🔗',
        'pulso': '📿',
        'charm': '✨'
    };
    
    const categoryNames = {
        'anillos': 'Anillos',
        'collares': 'Collares',
        'aretes': 'Aretes',
        'pulseras': 'Pulseras',
        'cadena': 'Cadenas',
        'esclava': 'Esclavas',
        'pulso': 'Pulsos',
        'dijes': 'Dijes'
    };
    
    let text = `🏪 *${storeName}*\n\n`;
    text += `👇 *Selecciona una categoría:*\n\n`;
    
    const categories = [];
    let categoryIndex = 0;
    
    for (const [category, items] of Object.entries(byCategory)) {
        categoryIndex++;
        categories.push({
            id: category,
            index: categoryIndex,
            name: categoryNames[category] || category,
            emoji: categoryEmojis[category] || '📦',
            count: items.length
        });
    }
    
    // Mostrar categorías numeradas
    categories.forEach(cat => {
        text += `${cat.index}. ${cat.emoji} *${cat.name}* (${cat.count} productos)\n`;
    });
    
    text += `\n💡 Escribe el número de la categoría.\n`;
    text += `Ejemplo: "1" para ver ${categories[0]?.name || 'productos'}\n`;
    text += `\n🔄 O escribe "ver todo" para listar todos los productos`;
    
    return {
        text,
        categories,
        products,
        byCategory
    };
}

/**
 * Formatea un menú de productos de una categoría específica
 * Muestra productos numerados de forma compacta
 */
export function formatProductMenu(products, categoryName, storeName, categoryIndex = null) {
    console.log(`📦 Formateando menú de productos: ${categoryName} (${products.length} productos)`);
    
    if (!products || products.length === 0) {
        return {
            text: `📦 *${categoryName}*\n\n😔 No hay productos en esta categoría.`,
            products: [],
            productsMap: {}
        };
    }
    
    // Crear un índice para los productos
    const productsMap = {};
    
    let text = `📦 *${categoryName}*\n`;
    text += `🏪 ${storeName}\n`;
    text += `━━━━━━━━━━━━━━━━━━━━\n\n`;
    
    products.forEach((product, index) => {
        const number = index + 1;
        productsMap[number] = product;

        const name = product.name || product.nombre || 'Producto';
        const description = product.description || product.descripcion;
        const menudeo = product.individualPrice ?? product.precio ?? product.price;
        const mayoreo = product.wholesalePrice ?? product.precioMayoreo ?? product.mayoreo;

        text += `${number}. *${name}*\n`;

        if (description) {
            text += `   📝 ${description}\n`;
        }

        if (menudeo !== undefined) {
            text += `   💰 Menudeo: $${menudeo}\n`;
        }

        if (mayoreo !== undefined) {
            text += `   🏷️ Mayoreo: $${mayoreo}\n`;
        }

        if (product.material) {
            text += `   💎 ${product.material}\n`;
        }

        text += '\n';
    });
    
    text += `━━━━━━━━━━━━━━━━━━━━\n\n`;
    text += `👇 *¿Cuál te interesa?*\n`;
    text += `Escribe el número para ver detalles y agregar al carrito.\n`;
    text += `Ejemplo: "2" o "ver detalles 3"\n\n`;
    text += `🔙 O escribe:\n`;
    text += `• "atrás" - Volver a categorías\n`;
    text += `• "cambiar tienda" - Ver otra tienda\n`;
    text += `• "carrito" - Ver tu carrito`;
    
    return {
        text,
        products,
        productsMap
    };
}

/**
 * Formatea los detalles de un producto individual
 * Listo para agregar al carrito
 */
export function formatProductDetails(product, productNumber, storeName) {
    console.log(`📄 Formateando detalles del producto: ${product.name}`, product);
    
    let text = `📄 *${product.name}*\n`;
    text += `━━━━━━━━━━━━━━━━━━━━\n\n`;
    
    // DESCRIPCIÓN (primera, es importante)
    if (product.description) {
        text += `📝 *Descripción:*\n${product.description}\n\n`;
    }
    
    // MATERIAL
    if (product.material) {
        text += `💎 *Material:* ${product.material}\n`;
    }
    
    // PESO
    if (product.weight) {
        text += `⚖️ *Peso:* ${product.weight}g\n`;
    }
    
    // TAMAÑO
    if (product.size) {
        text += `📏 *Tamaño:* ${product.size}\n`;
    }
    
    // COLOR
    if (product.color) {
        text += `🎨 *Color:* ${product.color}\n`;
    }
    
    // PRECIOS (importante)
    text += `\n`;
    const menudeo = product.individualPrice ?? product.precio ?? product.price;
    const mayoreo = product.wholesalePrice ?? product.precioMayoreo ?? product.mayoreo;

    text += `💰 *Precio Menudeo:* $${menudeo !== undefined ? menudeo : 'N/D'}\n`;
    if (mayoreo !== undefined) {
        text += `🏷️ *Precio Mayoreo:* $${mayoreo}\n`;
    }
    
    text += `\n━━━━━━━━━━━━━━━━━━━━\n\n`;
    text += `👇 *¿Deseas agregarla al carrito?*\n`;
    text += `Escribe:\n`;
    text += `• "agregar" o "sí" - Agregar 1 unidad\n`;
    text += `• "agregar 2" - Agregar 2 unidades\n`;
    text += `• "no" o "atrás" - Volver atrás\n`;
    text += `• "carrito" - Ver carrito\n`;
    
    return {
        text,
        product
    };
}

/**
 * Formatea un carrito mejorado con opciones claras
 */
export function formatImprovedCart(cart, total = 0, subtotal = 0) {
    if (!cart || cart.length === 0) {
        return {
            text: `🛒 *Tu Carrito*\n\n` +
                  `Tu carrito está vacío.\n\n` +
                  `💡 Escribe:\n` +
                  `• "cambiar tienda" - Para ver productos\n` +
                  `• "tiendas" - Para ver todas las tiendas`,
            items: []
        };
    }
    
    let text = `🛒 *Tu Carrito*\n`;
    text += `━━━━━━━━━━━━━━━━━━━━\n\n`;
    
    let totalPrice = 0;
    
    cart.forEach((item, index) => {
        const number = index + 1;
        text += `${number}. *${item.productName}*\n`;
        text += `   Cantidad: ${item.quantity}\n`;
        text += `   Precio unitario: $${item.unitPrice}\n`;
        text += `   Subtotal: $${item.subtotal.toFixed(2)}\n\n`;
        totalPrice += item.subtotal;
    });
    
    text += `━━━━━━━━━━━━━━━━━━━━\n`;
    text += `💰 *Total: $${totalPrice.toFixed(2)}*\n`;
    text += `━━━━━━━━━━━━━━━━━━━━\n\n`;
    
    text += `👇 *¿Qué deseas hacer?*\n`;
    text += `• "confirmar pedido" - Finalizar compra\n`;
    text += `• "seguir comprando" - Volver al catálogo\n`;
    text += `• "quitar X" - Eliminar producto (ej: "quitar 1")\n`;
    text += `• "limpiar carrito" - Vaciar todo\n`;
    
    return {
        text,
        items: cart,
        total: totalPrice
    };
}

/**
 * Menú de confirmación de pedido
 */
export function formatOrderConfirmation(cart, total) {
    let text = `📋 *Confirmación de Pedido*\n\n`;
    text += `━━━━━━━━━━━━━━━━━━━━\n`;
    text += `🛒 *Productos:*\n\n`;
    
    cart.forEach((item, index) => {
        text += `${index + 1}. ${item.productName}\n`;
        text += `   Cantidad: ${item.quantity} x $${item.unitPrice}\n`;
    });
    
    text += `\n💰 *Total: $${total.toFixed(2)}*\n`;
    text += `━━━━━━━━━━━━━━━━━━━━\n\n`;
    
    text += `✅ Para continuar, necesito tus datos:\n\n`;
    text += `Envía en este formato:\n`;
    text += `Nombre: Tu nombre\n`;
    text += `Teléfono: Tu teléfono\n`;
    text += `Dirección: Tu dirección\n\n`;
    text += `O escribe "cancelar" para anular el pedido.`;
    
    return {
        text,
        cartItems: cart,
        total
    };
}

/**
 * Menú principal después de seleccionar tienda
 */
export function formatStoreMainMenu(storeName) {
    let text = `🏪 *${storeName}*\n\n`;
    text += `¡Bienvenido! ¿Qué deseas hacer?\n\n`;
    text += `1️⃣ Ver productos por categoría\n`;
    text += `2️⃣ Ver todo el catálogo\n`;
    text += `3️⃣ Ver mi carrito\n`;
    text += `4️⃣ Cambiar de tienda\n\n`;
    text += `Escribe el número o el comando directamente.`;
    
    return { text };
}

/**
 * Formatea el catálogo completo de la tienda con todas las joyas
 */
export function formatStoreCatalog(products, storeName) {
    console.log(`📚 Formateando catálogo completo para ${storeName}`);
    
    if (!products || products.length === 0) {
        return {
            text: `📚 *Catálogo - ${storeName}*\n\n😔 No hay productos disponibles en este momento.`,
            products: [],
            productsMap: {}
        };
    }
    
    let text = `📚 *CATÁLOGO COMPLETO - ${storeName}*\n\n`;
    text += `Total de productos: ${products.length}\n\n`;
    
    const productsMap = {};
    
    products.forEach((product, index) => {
        const productKey = `catalog_${product._id}`;
        productsMap[productKey] = product;

        const name = product.nombre || product.name || 'Producto';
        const menudeo = product.precio ?? product.price ?? product.individualPrice;
        const mayoreo = product.wholesalePrice ?? product.precioMayoreo ?? product.mayoreo;
        const description = product.descripcion || product.description;

        text += `${index + 1}. ${name}\n`;
        if (menudeo !== undefined) {
            text += `   💰 Menudeo: $${menudeo}\n`;
        }
        if (mayoreo !== undefined) {
            text += `   🏷️ Mayoreo: $${mayoreo}\n`;
        }
        if (description) {
            text += `   📝 ${description}\n`;
        }
        text += `   🏷️ Categoría: ${product.category || 'Otros'}\n\n`;
    });
    
    text += `\n💡 Haz clic en un producto para ver detalles e imágenes\n`;
    
    return {
        text,
        products,
        productsMap
    };
}

/**
 * Formatea una "ventana emergente" visual para mostrar productos de una categoría
 * Incluye información completa: nombre, precio, descripción, etc.
 */
export function formatCategoryPopup(categoryProducts, categoryName, storeName) {
    if (!categoryProducts || categoryProducts.length === 0) {
        return {
            text: `📦 *${categoryName}*\n\n😔 No hay productos disponibles en esta categoría.`,
            products: categoryProducts,
            productsMap: {}
        };
    }

    // Crear mapa de productos por ID
    const productsMap = {};
    categoryProducts.forEach((product, index) => {
        productsMap[product._id.toString()] = product;
    });

    // Encabezado visual
    let popupText = `
╔════════════════════════╗
║  📦 ${categoryName.toUpperCase()}
║  🏪 ${storeName}
╚════════════════════════╝

`;

    // Mostrar cada producto en formato visual
    categoryProducts.forEach((product, index) => {
        const productNumber = index + 1;
        const name = product.nombre || product.name || 'Sin nombre';
        const menudeo = product.precio ?? product.price ?? product.individualPrice ?? 'N/D';
        const mayoreo = product.wholesalePrice ?? product.precioMayoreo ?? product.mayoreo;
        const description = product.descripcion || product.description || '';

        popupText += `
${productNumber}️⃣ *${name}*
💰 Menudeo: $${menudeo}`;

        if (mayoreo !== undefined) {
            popupText += `\n🏷️ Mayoreo: $${mayoreo}`;
        }

        if (description) {
            popupText += `\n📝 ${description}`;
        }

        popupText += `\n➕ Haz clic para detalles\n`;
        if (index < categoryProducts.length - 1) {
            popupText += `${'─'.repeat(26)}\n`;
        }
    });

    popupText += `
╔════════════════════════╗
║ 👆 Selecciona un producto
║    para ver más detalles
║    e imágenes
╚════════════════════════╝`;

    return {
        text: popupText,
        products: categoryProducts,
        productsMap
    };
}

/**
 * Formatea una "mini página" del catálogo de la tienda
 * Muestra resumen de categorías con cantidad de productos y precios
 */
export function formatStoreShowcase(products, storeName, storeAddress, storePhone) {
    if (!products || products.length === 0) {
        return {
            text: `🏪 *${storeName}*\n\n😔 No hay productos disponibles en este momento.`,
            categories: {}
        };
    }

    // Agrupar productos por categoría
    const byCategory = {};
    const categoryEmojis = {
        'ring': '💍',
        'necklace': '📿',
        'earrings': '👂',
        'pulseras': '📿',
        'cadena': '⛓️',
        'esclava': '🔗',
        'pulso': '📿',
        'charm': '✨',
        'anillos': '💍',
        'collares': '📿',
        'pendientes': '👂',
        'pulseras': '📿'
    };

    products.forEach(product => {
        const category = product.category || 'Otros';
        if (!byCategory[category]) {
            byCategory[category] = [];
        }
        byCategory[category].push(product);
    });

    // Construir la mini página
    let text = `
╔══════════════════════════════════════╗
║         🏪 ${storeName.toUpperCase()}
╚══════════════════════════════════════╝

📍 ${storeAddress}
📱 ${storePhone}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

📚 *NUESTRO CATÁLOGO*

Total de productos: ${products.length}

`;

    // Mostrar resumen por categoría
    Object.entries(byCategory).forEach(([category, items], index) => {
        const emoji = categoryEmojis[category.toLowerCase()] || '✨';
        
        // Encontrar el precio mínimo y máximo en la categoría
        const prices = items
            .map(p => p.precio || p.price || 0)
            .filter(p => p > 0)
            .sort((a, b) => a - b);
        
        const minPrice = prices.length > 0 ? prices[0] : 'N/A';
        const maxPrice = prices.length > 0 ? prices[prices.length - 1] : 'N/A';
        
        text += `${emoji} *${category}*
   📦 ${items.length} productos
   💰 Desde $${minPrice}${minPrice !== maxPrice && maxPrice !== 'N/A' ? ` hasta $${maxPrice}` : ''}
   
`;
    });

    text += `
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

👇 *SELECCIONA UNA CATEGORÍA*

Escribe el nombre de la categoría o haz clic
para ver todos los productos disponibles.

Ejemplo: "anillos", "collares", "pendientes"

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
`;

    return {
        text,
        categories: byCategory,
        totalProducts: products.length
    };
}
