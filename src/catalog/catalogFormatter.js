// Formateador de catálogos completos
import { getProductImages } from './responseFormatter.js';

/**
 * Formatea el catálogo completo de una tienda
 * @param {Array} products - Array de productos
 * @param {String} storeName - Nombre de la tienda
 * @returns {Object} Objeto con texto formateado e imágenes
 */
export function formatStoreCatalog(products, storeName) {
    console.log(`📋 Formateando catálogo para ${storeName}: ${products?.length || 0} productos`);
    
    if (!products || products.length === 0) {
        return {
            text: `📋 *Catálogo de ${storeName}*\n\n` +
                  `😔 Esta tienda no tiene productos disponibles en este momento.\n\n` +
                  `💡 Intenta:\n` +
                  `• Escribir "cambiar tienda" para ver otra tienda\n` +
                  `• Buscar productos específicos: "buscar anillos"\n` +
                  `• Ver todas las tiendas: "tiendas"`,
            images: []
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
    
    // Mapeo de categorías para mostrar en español
    const categoryNames = {
        'ring': '💍 Anillos',
        'necklace': '📿 Collares',
        'earrings': '👂 Pendientes',
        'pulseras': '📿 Pulseras',
        'cadena': '⛓️ Cadenas',
        'esclava': '🔗 Esclavas',
        'pulso': '📿 Pulsos',
        'charm': '✨ Charms'
    };
    
    let text = `📋 *Catálogo de ${storeName}*\n\n`;
    text += `✨ *${products.length} productos disponibles*\n\n`;
    text += `━━━━━━━━━━━━━━━━━━━━\n\n`;
    
    // Contador global para numeración única
    let globalIndex = 0;
    
    // Mostrar productos agrupados por categoría
    for (const [category, items] of Object.entries(byCategory)) {
        const categoryDisplay = categoryNames[category] || `📦 ${category}`;
        text += `${categoryDisplay} (${items.length})\n`;
        text += `━━━━━━━━━━━━━━━━━━━━\n`;
        
        // Mostrar todos los productos de la categoría (no solo 10)
        items.forEach((product, index) => {
            globalIndex++;
            text += `\n${globalIndex}. *${product.name || 'Producto'}*\n`;
            
            if (product.individualPrice) {
                text += `   💰 $${product.individualPrice}`;
                if (product.wholesalePrice) {
                    text += ` | Mayorista: $${product.wholesalePrice}`;
                }
                text += '\n';
            }
            
            if (product.material) {
                text += `   💎 ${product.material}\n`;
            }
            
            if (product.stock !== undefined) {
                const available = product.stock > 0;
                text += `   ${available ? '✅' : '❌'} Stock: ${product.stock}\n`;
            }
        });
        
        text += '\n';
    }
    
    text += `\n━━━━━━━━━━━━━━━━━━━━\n\n`;
    text += `🛒 *Para hacer un pedido:*\n`;
    text += `Escribe el número del producto que deseas.\n`;
    text += `Ejemplo: "quiero el 1" o "agregar 3" o "pedido 5"\n\n`;
    text += `💡 *Otros comandos:*\n`;
    text += `• "ver carrito" - Ver tu carrito\n`;
    text += `• "buscar anillos" - Buscar productos\n`;
    text += `• "cambiar tienda" - Ver otra tienda\n`;
    
    // Obtener imágenes de los primeros productos
    const images = getProductImages(products.slice(0, 5));
    
    return {
        text,
        images
    };
}

