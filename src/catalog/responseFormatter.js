import pkg from 'whatsapp-web.js';
const { MessageMedia } = pkg;
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Formatea la respuesta según el tipo de consulta y los resultados
 * @param {Object} intent - Intención del usuario
 * @param {Array} products - Productos encontrados
 * @param {String} storeName - Nombre de la tienda (opcional)
 */
export function formatProductResponse(intent, products, storeName = null) {
    if (!products || products.length === 0) {
        return {
            text: '😔 No encontré productos que coincidan con tu búsqueda.\n\n💡 Intenta buscar por:\n• Categoría (anillos, collares, pulseras)\n• Nombre del producto\n• Material (oro, plata)'
        };
    }
    
    let response = {
        text: '',
        images: [],
        caption: ''
    };
    
    switch (intent.type) {
        case 'price':
            response.text = formatPriceResponse(products);
            break;
            
        case 'image':
            response.text = formatImageResponse(products);
            response.images = getProductImages(products);
            break;
            
        case 'measure':
            response.text = formatMeasureResponse(products);
            break;
            
        case 'availability':
            response.text = formatAvailabilityResponse(products);
            break;
            
        case 'catalog':
            response.text = formatCatalogResponse(products);
            break;
            
        default:
            response.text = formatGeneralResponse(products);
            response.images = getProductImages(products.slice(0, 3)); // Máximo 3 imágenes
    }
    
    return response;
}

function formatPriceResponse(products) {
    if (products.length === 1) {
        const p = products[0];
        let text = `💰 *${p.name || 'Producto'}*\n\n`;
        text += `Precio individual: $${p.individualPrice || 'N/A'}\n`;
        if (p.wholesalePrice) {
            text += `Precio mayorista: $${p.wholesalePrice}\n`;
        }
        if (p.description) {
            text += `\n${p.description}`;
        }
        return text;
    }
    
    let text = `💰 *Precios encontrados:*\n\n`;
    products.slice(0, 5).forEach(p => {
        text += `• *${p.name || 'Producto'}*: $${p.individualPrice || 'N/A'}\n`;
    });
    
    if (products.length > 5) {
        text += `\n... y ${products.length - 5} más. Sé más específico para ver todos.`;
    }
    
    return text;
}

function formatImageResponse(products) {
    if (products.length === 1) {
        return `📸 *${products[0].name || 'Producto'}*\n\n${products[0].description || ''}`;
    }
    
    let text = `📸 *Imágenes encontradas:*\n\n`;
    products.slice(0, 5).forEach(p => {
        text += `• ${p.name || 'Producto'}\n`;
    });
    
    return text;
}

function formatMeasureResponse(products) {
    if (products.length === 1) {
        const p = products[0];
        let text = `📏 *${p.name || 'Producto'}*\n\n`;
        
        if (p.weight) {
            text += `Peso: ${p.weight} g\n`;
        }
        if (p.location) {
            text += `Ubicación: ${p.location}\n`;
        }
        if (p.subcategory) {
            text += `Subcategoría: ${p.subcategory}\n`;
        }
        if (!p.weight && !p.location) {
            text += `Información de medidas no disponible\n`;
        }
        
        return text;
    }
    
    let text = `📏 *Información encontrada:*\n\n`;
    products.slice(0, 5).forEach(p => {
        text += `• *${p.name || 'Producto'}*: `;
        if (p.weight) {
            text += `Peso: ${p.weight} g`;
        } else {
            text += `Info no disponible`;
        }
        text += '\n';
    });
    
    return text;
}

function formatAvailabilityResponse(products) {
    let text = `📦 *Disponibilidad:*\n\n`;
    
    products.slice(0, 5).forEach(p => {
        const available = p.stock > 0 && p.status !== 'inactive';
        const emoji = available ? '✅' : '❌';
        text += `${emoji} *${p.name || 'Producto'}*: ${available ? 'Disponible' : 'No disponible'}`;
        if (p.stock !== undefined) {
            text += ` (Stock: ${p.stock})`;
        }
        if (p.minStock) {
            text += ` | Mínimo: ${p.minStock}`;
        }
        text += '\n';
    });
    
    return text;
}

function formatCatalogResponse(products) {
    let text = `📋 *Catálogo de Joyería*\n\n`;
    
    // Agrupar por categoría
    const byCategory = {};
    products.forEach(p => {
        const cat = p.category || 'Otros';
        if (!byCategory[cat]) byCategory[cat] = [];
        byCategory[cat].push(p);
    });
    
    for (const [category, items] of Object.entries(byCategory)) {
        text += `*${category.toUpperCase()}*\n`;
        items.slice(0, 5).forEach(p => {
            text += `• ${p.name || 'Producto'} - $${p.individualPrice || 'N/A'}\n`;
        });
        text += '\n';
    }
    
    return text;
}

function formatGeneralResponse(products) {
    if (products.length === 1) {
        const p = products[0];
        let text = `✨ *${p.name || 'Producto'}*\n\n`;
        
        if (p.description) text += `${p.description}\n\n`;
        if (p.individualPrice) {
            text += `💰 Precio individual: $${p.individualPrice}\n`;
            if (p.wholesalePrice) {
                text += `💰 Precio mayorista: $${p.wholesalePrice}\n`;
            }
        }
        if (p.category) text += `📂 Categoría: ${p.category}\n`;
        if (p.material) text += `💎 Material: ${p.material}\n`;
        if (p.weight) text += `⚖️ Peso: ${p.weight} g\n`;
        if (p.sku) text += `🏷️ SKU: ${p.sku}\n`;
        
        const available = p.stock > 0 && p.status !== 'inactive';
        text += `${available ? '✅ Disponible' : '❌ No disponible'}`;
        if (p.stock !== undefined) {
            text += ` (Stock: ${p.stock})`;
        }
        text += '\n';
        
        return text;
    }
    
    let text = `🔍 *Resultados de búsqueda:*\n\n`;
    products.slice(0, 5).forEach(p => {
        text += `• *${p.name || 'Producto'}* - $${p.individualPrice || 'N/A'}\n`;
    });
    
    if (products.length > 5) {
        text += `\n... y ${products.length - 5} más. Escribe el nombre completo para ver detalles.`;
    }
    
    return text;
}

export function getProductImages(products) {
    const images = [];
    
    products.forEach(product => {
        // Las imágenes están en el array 'images' y pueden ser base64 o URLs
        if (product.images && Array.isArray(product.images) && product.images.length > 0) {
            product.images.forEach(img => {
                // Si es base64 (data:image/...)
                if (img.startsWith('data:image/')) {
                    // Guardar temporalmente el base64 para enviarlo
                    images.push({
                        data: img,
                        isBase64: true
                    });
                }
                // Si es una URL completa
                else if (img.startsWith('http://') || img.startsWith('https://')) {
                    images.push({
                        url: img,
                        isBase64: false
                    });
                }
                // Si es una ruta relativa
                else {
                    const imagePath = img.startsWith('/') 
                        ? img 
                        : path.join(process.cwd(), 'uploads', img);
                    images.push({
                        path: imagePath,
                        isBase64: false
                    });
                }
            });
        }
    });
    
    return images;
}

