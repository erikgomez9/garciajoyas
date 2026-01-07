// Servidor web para mostrar catálogos de tiendas
import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';
import { networkInterfaces } from 'os';
import { getDatabaseConnection } from '../database/connection.js';
import mongoose from 'mongoose';
import { formatStoreTicket } from '../utils/ticketFormatter.js';
import { sendTextMessage as sendWhatsAppCloudMessage, isConfigured as isCloudAPIConfigured } from '../services/whatsappCloudAPI.js';
import { sendTextMessage as sendTwilioMessage, isConfigured as isTwilioConfigured } from '../services/twilioAPI.js';
import { createOrderInBackend } from '../services/backendAPI.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.CATALOG_PORT || process.env.PORT || 3001;

// Caché para catálogos generados (evita regenerar HTML en cada request)
const catalogCache = new Map();
const CACHE_DURATION = 30 * 60 * 1000; // 30 minutos (aumentado para mejor rendimiento)
const MAX_CACHE_SIZE = 50;

// Limpiar caché expirado cada 30 minutos
setInterval(() => {
    const now = Date.now();
    let cleaned = 0;
    for (const [key, value] of catalogCache.entries()) {
        if (now - value.timestamp >= CACHE_DURATION) {
            catalogCache.delete(key);
            cleaned++;
        }
    }
    if (cleaned > 0) {
        console.log(`🧹 Limpiado caché de catálogos: ${cleaned} entradas expiradas`);
    }
}, 30 * 60 * 1000);

// Middleware
// CORS: Permitir requests desde el frontend Quasar (puerto 9000) y otros orígenes
app.use(cors({
    origin: ['http://localhost:9000', 'http://127.0.0.1:9000', 'http://localhost:8080', 'http://127.0.0.1:8080'],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.set('view engine', 'html');

function generateCatalogHTML(store, products) {
    const escapeHtml = (str = '') => String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    const jsString = (str = '') => JSON.stringify(String(str)).replace(/</g, '\\x3C');

    const safeStoreName = escapeHtml(store.name || 'Tienda');
    const safeStoreAddress = escapeHtml(store.address || 'No disponible');
    const safeStorePhone = escapeHtml(store.phone || 'No disponible');

    const byCategory = {};

    // Si no hay productos, mostrar mensaje
    if (!products || products.length === 0) {
        return `<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta http-equiv="X-UA-Compatible" content="IE=edge">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="description" content="Catálogo de productos de ${safeStoreName}">
    <title>${safeStoreName} - Catálogo</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            min-height: 100vh;
            padding: 20px;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        .container {
            max-width: 600px;
            background: white;
            border-radius: 15px;
            padding: 40px;
            text-align: center;
            box-shadow: 0 15px 35px rgba(0, 0, 0, 0.15);
        }
        h1 { color: #667eea; margin-bottom: 20px; }
        p { color: #666; font-size: 1.1em; }
    </style>
</head>
<body>
    <div class="container">
        <h1>🏪 ${safeStoreName}</h1>
        <p>📦 No hay productos disponibles en este momento.</p>
        <p style="margin-top: 20px; color: #999;">Por favor, contacta con la tienda para más información.</p>
    </div>
</body>
</html>`;
    }

    products.forEach(product => {
        const category = product.category || 'Otros';
        if (!byCategory[category]) byCategory[category] = [];
        byCategory[category].push(product);
    });

    let categoriesHTML = '';
    let productsHTML = '';

    Object.entries(byCategory).forEach(([category, items], index) => {
        const categoryId = `cat_${index}`;

        // Escapar el categoryId para uso en onclick (solo escapar comillas simples)
        const safeCategoryId = categoryId.replace(/'/g, "\\'");
        categoriesHTML += `
        <button class="category-btn" onclick="showCategory('${safeCategoryId}')">
            <span class="cat-name">${escapeHtml(category)}</span>
            <span class="cat-count">${items.length} productos</span>
        </button>`;

        // Mostrar la primera categoría por defecto, ocultar las demás
        const isFirstCategory = index === 0;
        productsHTML += `<div id="${categoryId}" class="category-section" style="display:${isFirstCategory ? 'block' : 'none'};">
            <h2>${escapeHtml(category)}</h2>
            <div class="products-grid">`;

        items.forEach(product => {
            try {
            const name = product.name || product.nombre || 'Producto';
            const safeName = escapeHtml(name);
            const price = Number(product.individualPrice || product.precio || product.price || 0);
                const wholesalePrice = Number(product.wholesalePrice || product.precioMayoreo || product.mayoreo || 0);
            const image = product.images?.[0] || product.imagenes?.[0] || product.imagen || '/default-jewelry.png';
            const description = product.description || product.descripcion || '';
            const material = product.material || '';
            const weight = product.weight || '';
                const size = product.size || product.medida || '';
                const stock = Number(product.stock || 0);
                
                // Manejar _id de forma segura
                let productId = '';
                if (product._id) {
                    productId = typeof product._id === 'object' && product._id.toString ? product._id.toString() : String(product._id);
                } else if (product.id) {
                    productId = typeof product.id === 'object' && product.id.toString ? product.id.toString() : String(product.id);
                } else {
                    // Generar un ID temporal si no existe
                    productId = 'temp_' + Math.random().toString(36).substr(2, 9);
                }

                // Manejar imágenes de forma segura
                let images = [];
                if (Array.isArray(product.images) && product.images.length > 0) {
                    images = product.images;
                } else if (Array.isArray(product.imagenes) && product.imagenes.length > 0) {
                    images = product.imagenes;
                } else if (product.imagen) {
                    images = [product.imagen];
                } else {
                    images = [image];
                }
                
            const firstImage = images[0] || image;
                const imagesArray = Array.isArray(images) ? images : [firstImage];
                // Crear array JSON seguro para JavaScript
                const imagesJson = JSON.stringify(imagesArray.map(img => String(img || '')));

                // Preparar datos para búsqueda (todo en minúsculas y sin acentos para mejor búsqueda)
                const searchableName = (name || '').toLowerCase();
                const searchableDescription = (description || '').toLowerCase();
                const searchableMaterial = (material || '').toLowerCase();
                const searchableCategory = (category || '').toLowerCase();
                const searchableText = [searchableName, searchableDescription, searchableMaterial, searchableCategory].join(' ');

                // Escapar valores para data attributes
                const safeImageSrc = escapeHtml(firstImage);
                const safeProductId = escapeHtml(productId);
                const safeNameForJs = escapeHtml(name);
                // Para el precio, no necesita comillas ya que es un número
                const safePrice = price;
                // Para el array de imágenes, usar JSON.stringify
                const safeImagesArray = imagesJson;

            productsHTML += `
            <div class="product-card" 
                 data-category="${escapeHtml(category)}" 
                 data-price="${price}" 
                 data-stock="${stock}" 
                 data-name="${escapeHtml(searchableName)}"
                 data-description="${escapeHtml(searchableDescription)}"
                 data-material="${escapeHtml(searchableMaterial)}"
                 data-searchable="${escapeHtml(searchableText)}">
                <div class="product-image" 
                     data-image-src="${safeImageSrc}" 
                     data-product-name="${safeNameForJs}" 
                     data-images-array='${safeImagesArray}'
                     style="cursor: pointer; position: relative;">
                    <img src="${escapeHtml(firstImage)}" alt="${safeName}" 
                         loading="lazy" 
                         decoding="async"
                         onload="this.style.opacity = '1';" 
                         onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22200%22 height=%22200%22%3E%3Crect fill=%22%23f0f0f0%22 width=%22200%22 height=%22200%22/%3E%3Ctext x=%2250%25%22 y=%2250%25%22 text-anchor=%22middle%22 dy=%22.3em%22 fill=%22%23999%22%3EImagen no disponible%3C/text%3E%3C/svg%3E'; this.style.opacity = '1';"
                         style="opacity: 0.3; transition: opacity 0.3s; width: 100%; height: 100%; object-fit: cover;">
                    <div style="position: absolute; top: 10px; right: 10px; background: rgba(0,0,0,0.6); color: white; padding: 8px 12px; border-radius: 50%; font-size: 1.2em; opacity: 0; transition: opacity 0.3s;">🔍</div>
                </div>
                <div class="product-info">
                    <h3 onclick="showProductDetails(${safeProductId})" style="cursor: pointer;">${safeName}</h3>
                    ${material ? `<p class="material">💎 ${escapeHtml(material)}</p>` : ''}
                    ${size ? `<p class="size">📏 Medida: ${escapeHtml(size)}</p>` : ''}
                    ${weight ? `<p class="weight">⚖️ Peso: ${escapeHtml(weight)}g</p>` : ''}
                    ${description ? `<p class="description">${escapeHtml(description.substring(0, 100))}${description.length > 100 ? '...' : ''}</p>` : ''}
                    <div class="product-footer">
                        <div class="price-section">
                            <span class="price">💰 Menudeo: $${price.toFixed(2)}</span>
                            ${wholesalePrice > 0 ? `<span class="wholesale-price">🏷️ Mayoreo: $${wholesalePrice.toFixed(2)}</span>` : ''}
                        </div>
                        <button class="add-btn" data-product-id="${escapeHtml(productId)}" data-product-name="${escapeHtml(name)}" data-product-price="${price}">➕ Agregar</button>
                    </div>
                </div>
            </div>`;
            } catch(err) {
                console.error('Error procesando producto:', err, product);
                // Continuar con el siguiente producto
            }
        });

        productsHTML += `</div></div>`;
    });

    return `<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta http-equiv="X-UA-Compatible" content="IE=edge">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="description" content="Catálogo de productos de ${safeStoreName}">
    <title>${safeStoreName} - Catálogo</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            min-height: 100vh;
            padding: 20px;
        }
        .container {
            max-width: 1200px;
            margin: 0 auto;
            background: #fff;
            border-radius: 15px;
            box-shadow: 0 15px 35px rgba(0, 0, 0, 0.15);
            overflow: hidden;
        }
        header {
            padding: 30px;
            background: linear-gradient(135deg, #764ba2 0%, #667eea 100%);
            color: white;
            text-align: center;
        }
        header h1 { font-size: 2.2em; margin-bottom: 10px; }
        .store-info { padding: 20px; display: flex; gap: 20px; flex-wrap: wrap; background: #f8f9ff; }
        .store-info p { color: #444; }
        .categories-section {
            padding: 20px;
            display: flex;
            flex-wrap: wrap;
            gap: 10px;
            justify-content: center;
            border-bottom: 2px solid #eee;
        }
        .category-btn {
            padding: 12px 20px;
            border: 2px solid #667eea;
            border-radius: 25px;
            background: white;
            color: #444;
            cursor: pointer;
            display: flex;
            flex-direction: column;
            align-items: center;
            gap: 4px;
            min-width: 140px;
            transition: all 0.2s ease;
            box-shadow: 0 5px 15px rgba(102, 126, 234, 0.2);
        }
        .category-btn:hover { background: #667eea; color: white; transform: translateY(-2px); }
        .category-btn.active { background: #667eea; color: white; transform: translateY(-2px); }
        .category-btn .cat-name { font-weight: bold; }
        .category-btn .cat-count { font-size: 0.9em; opacity: 0.8; }
        .category-section { padding: 30px; animation: fadeIn 0.3s ease; min-height: 200px; }
        .category-section[style*="display: block"] { display: block !important; visibility: visible !important; }
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        .category-section h2 { color: #667eea; margin-bottom: 30px; font-size: 1.8em; text-align: center; }
        .products-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 25px; margin-bottom: 40px; min-height: 100px; }
        .product-card { display: block !important; visibility: visible !important; }
        .products-section { min-height: 400px; }
        .product-card {
            background: white;
            border-radius: 10px;
            overflow: hidden;
            box-shadow: 0 5px 15px rgba(0,0,0,0.1);
            transition: all 0.3s ease;
            border: 1px solid #f0f0f0;
        }
        .product-card:hover { transform: translateY(-5px); box-shadow: 0 15px 30px rgba(0,0,0,0.15); }
        .product-image { width: 100%; height: 220px; background: #f5f5f5; display: flex; align-items: center; justify-content: center; overflow: hidden; position: relative; cursor: pointer; }
        .product-image img { width: 100%; height: 100%; object-fit: cover; transition: transform 0.3s ease, opacity 0.3s ease; }
        .product-image img { opacity: 1 !important; }
        .product-card:hover .product-image img { transform: scale(1.05); }
        .product-image::after { content: '🔍'; position: absolute; top: 10px; right: 10px; background: rgba(0,0,0,0.7); color: white; padding: 5px 10px; border-radius: 5px; opacity: 0; transition: opacity 0.3s; }
        .product-image:hover::after { opacity: 1; }
        .product-image:hover > div { opacity: 1 !important; }
        .product-info { padding: 20px; }
        .product-info h3 { margin-bottom: 10px; color: #333; }
        .material, .weight, .size, .description { color: #666; margin-bottom: 6px; font-size: 0.95em; }
        .product-footer { display: flex; flex-direction: column; gap: 10px; margin-top: 10px; }
        .price-section { display: flex; flex-direction: column; gap: 5px; }
        .price { font-size: 1.1em; font-weight: bold; color: #25D366; }
        .wholesale-price { font-size: 1em; font-weight: bold; color: #667eea; }
        .add-btn { padding: 8px 14px; border: none; background: #25D366; color: white; border-radius: 8px; cursor: pointer; transition: all 0.2s ease; width: 100%; }
        .add-btn:hover { background: #1fa855; transform: translateY(-1px); }
        .cart-widget {
            position: fixed;
            bottom: 30px;
            right: 30px;
            background: linear-gradient(135deg, #25D366 0%, #1fa855 100%);
            color: white;
            padding: 16px 24px;
            border-radius: 50px;
            box-shadow: 0 8px 25px rgba(37, 211, 102, 0.5);
            cursor: pointer;
            display: flex;
            align-items: center;
            gap: 12px;
            font-weight: bold;
            font-size: 1.1em;
            transition: all 0.3s ease;
            z-index: 1000;
        }
        .cart-widget:hover {
            transform: translateY(-3px);
            box-shadow: 0 12px 35px rgba(37, 211, 102, 0.6);
        }
        .cart-count { 
            background: white; 
            color: #25D366; 
            padding: 6px 12px; 
            border-radius: 20px; 
            font-weight: bold;
            font-size: 0.9em;
            min-width: 28px;
            text-align: center;
            animation: pulse 0.3s ease;
        }
        @keyframes pulse {
            0% { transform: scale(1); }
            50% { transform: scale(1.2); }
            100% { transform: scale(1); }
        }
        .modal { 
            display: none; 
            position: fixed; 
            z-index: 10000; 
            left: 0; 
            top: 0; 
            width: 100%; 
            height: 100%; 
            overflow: auto; 
            background-color: rgba(0,0,0,0.6);
            backdrop-filter: blur(4px);
            animation: fadeIn 0.3s ease;
        }
        .modal-content { 
            background: white; 
            margin: 3% auto; 
            padding: 0;
            border: none;
            width: 90%; 
            max-width: 600px; 
            border-radius: 20px; 
            box-shadow: 0 20px 60px rgba(0,0,0,0.3);
            animation: slideUp 0.3s ease;
            max-height: 90vh;
            display: flex;
            flex-direction: column;
        }
        @keyframes slideUp {
            from {
                transform: translateY(50px);
                opacity: 0;
            }
            to {
                transform: translateY(0);
                opacity: 1;
            }
        }
        .modal-header {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            padding: 25px 30px;
            border-radius: 20px 20px 0 0;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }
        .modal-header h2 {
            margin: 0;
            font-size: 1.8em;
        }
        .close { 
            color: white; 
            font-size: 32px; 
            font-weight: bold; 
            cursor: pointer;
            line-height: 1;
            transition: transform 0.2s ease;
            width: 35px;
            height: 35px;
            display: flex;
            align-items: center;
            justify-content: center;
            border-radius: 50%;
            background: rgba(255,255,255,0.2);
        }
        .close:hover {
            transform: rotate(90deg);
            background: rgba(255,255,255,0.3);
        }
        .modal-body {
            padding: 25px 30px;
            overflow-y: auto;
            flex: 1;
        }
        .cart-items { 
            margin: 0;
            max-height: 400px;
            overflow-y: auto;
            /* Compatibilidad Firefox */
            scrollbar-width: thin;
            scrollbar-color: #667eea #f1f1f1;
        }
        /* Compatibilidad Chrome/Safari/Edge */
        .cart-items::-webkit-scrollbar {
            width: 8px;
        }
        .cart-items::-webkit-scrollbar-track {
            background: #f1f1f1;
            border-radius: 10px;
        }
        .cart-items::-webkit-scrollbar-thumb {
            background: #667eea;
            border-radius: 10px;
        }
        .cart-item { 
            display: flex; 
            justify-content: space-between; 
            align-items: center; 
            padding: 20px;
            border-bottom: 1px solid #f0f0f0;
            transition: background 0.2s ease;
            border-radius: 10px;
            margin-bottom: 10px;
        }
        .cart-item:hover {
            background: #f8f9ff;
        }
        .cart-item-info { 
            flex: 1; 
            margin-right: 15px; 
        }
        .cart-item-name { 
            font-weight: bold; 
            margin-bottom: 8px;
            color: #333;
            font-size: 1.1em;
        }
        .cart-item-price { 
            color: #666;
            font-size: 0.95em;
        }
        .cart-item-subtotal {
            color: #25D366;
            font-weight: bold;
            font-size: 1.1em;
            margin-top: 5px;
        }
        .quantity-control { 
            display: flex; 
            align-items: center; 
            gap: 12px;
            background: #f8f9ff;
            padding: 8px;
            border-radius: 10px;
        }
        .quantity-btn { 
            padding: 8px 14px; 
            border: 2px solid #667eea; 
            background: white; 
            color: #667eea;
            border-radius: 8px; 
            cursor: pointer;
            font-weight: bold;
            font-size: 1.1em;
            transition: all 0.2s ease;
            min-width: 40px;
            text-align: center;
        }
        .quantity-btn:hover {
            background: #667eea;
            color: white;
            transform: scale(1.1);
        }
        .quantity-display {
            font-weight: bold;
            color: #333;
            min-width: 30px;
            text-align: center;
        }
        .remove-btn { 
            color: #ff6b6b; 
            cursor: pointer; 
            font-size: 1.5em;
            padding: 8px;
            border-radius: 50%;
            transition: all 0.2s ease;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        .remove-btn:hover {
            background: #ffebee;
            transform: scale(1.2);
        }
        .cart-total { font-size: 1.3em; font-weight: bold; text-align: right; margin-top: 10px; }
        .form-group { margin: 12px 0; display: flex; flex-direction: column; }
        .form-group label { margin-bottom: 5px; color: #444; }
        .form-group input:focus, .form-group textarea:focus { 
            outline: none; 
            border-color: #667eea; 
            box-shadow: 0 0 8px rgba(102, 126, 234, 0.3); 
        }
        .btn-group { 
            display: flex; 
            gap: 10px; 
            margin-top: 20px; 
        }
        .btn-primary:hover { 
            transform: translateY(-2px); 
            box-shadow: 0 8px 20px rgba(37, 211, 102, 0.4); 
        }
        .btn-secondary:hover { 
            background: #e0e0e0; 
            transform: translateY(-2px);
        }
        .empty-cart { text-align: center; padding: 30px; color: #999; }
        .empty-cart p { font-size: 1.1em; margin-bottom: 15px; }
        footer { background: #f5f5f5; padding: 30px 20px; text-align: center; color: #666; border-top: 1px solid #eee; }
        footer p { margin: 10px 0; font-size: 0.95em; }
        .whatsapp-btn { display: inline-block; margin-top: 15px; padding: 12px 30px; background: #25D366; color: white; border-radius: 25px; text-decoration: none; font-weight: bold; transition: all 0.3s ease; }
        .whatsapp-btn:hover { background: #1fa855; transform: translateY(-2px); box-shadow: 0 5px 15px rgba(37, 211, 102, 0.4); }
        
        /* Animaciones */
        @keyframes slideIn {
            from { transform: translateX(100%); opacity: 0; }
            to { transform: translateX(0); opacity: 1; }
        }
        @keyframes slideOut {
            from { transform: translateX(0); opacity: 1; }
            to { transform: translateX(100%); opacity: 0; }
        }
        
        /* Modo oscuro */
        body.dark-mode {
            background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
        }
        body.dark-mode .container {
            background: #2d2d44;
            color: #e0e0e0;
        }
        body.dark-mode header {
            background: linear-gradient(135deg, #16213e 0%, #1a1a2e 100%);
        }
        body.dark-mode .product-card {
            background: #3d3d5c;
            border-color: #4d4d6c;
        }
        body.dark-mode .product-info h3 { color: #e0e0e0; }
        body.dark-mode .store-info { background: #2d2d44; }
        body.dark-mode .search-section { background: #2d2d44; }
        body.dark-mode input, body.dark-mode select {
            background: #3d3d5c;
            color: #e0e0e0;
            border-color: #4d4d6c;
        }
        
        /* Lightbox para imágenes */
        .lightbox { 
            display: none; 
            position: fixed; 
            z-index: 10000; 
            left: 0; 
            top: 0; 
            width: 100%; 
            height: 100%; 
            background: rgba(0,0,0,0.95);
            backdrop-filter: blur(5px);
            animation: fadeIn 0.3s ease;
        }
        .lightbox-content { 
            position: relative; 
            margin: auto; 
            padding: 20px; 
            max-width: 95%; 
            max-height: 95%; 
            top: 50%; 
            transform: translateY(-50%);
            display: flex;
            flex-direction: column;
            align-items: center;
            justify-content: center;
        }
        .lightbox img { 
            max-width: 100%; 
            max-height: 85vh; 
            object-fit: contain;
            border-radius: 10px;
            box-shadow: 0 10px 40px rgba(0,0,0,0.5);
        }
        .lightbox-close { 
            position: absolute; 
            top: 20px; 
            right: 35px; 
            color: #f1f1f1; 
            font-size: 45px; 
            font-weight: bold; 
            cursor: pointer;
            z-index: 10001;
            width: 50px;
            height: 50px;
            display: flex;
            align-items: center;
            justify-content: center;
            border-radius: 50%;
            background: rgba(0,0,0,0.5);
            transition: all 0.3s ease;
        }
        .lightbox-close:hover {
            background: rgba(255,255,255,0.2);
            transform: rotate(90deg);
        }
        
        @media (max-width: 768px) {
            header h1 { font-size: 1.8em; }
            .products-grid { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 15px; }
            .categories-section { flex-direction: column; align-items: stretch; }
            .category-btn { width: 100%; }
            .search-section > div { flex-direction: column; }
            .search-section input, .search-section select, .search-section button { width: 100%; }
        }
    </style>
</head>
<body>
    <div class="container">
        <header>
            <h1>💎 ${safeStoreName}</h1>
            <p>Catálogo Completo</p>
        </header>

        <div class="store-info">
            <div style="flex: 1 1 auto;">
                <p><strong>📍 Dirección:</strong> ${safeStoreAddress}</p>
                <p><strong>📱 Teléfono:</strong> ${safeStorePhone}</p>
                <p><strong>📦 Total de productos:</strong> ${products.length}</p>
            </div>
            <div style="flex: 0 0 260px; margin-left: 20px; padding: 12px 14px; border-radius: 10px; background: #f8f9ff; border: 1px solid #e2e6ff;">
                <h3 style="margin: 0 0 6px 0; font-size: 0.95em; color: #333;">📜 Historial de tus pedidos</h3>
                <p style="margin: 0 0 8px 0; font-size: 0.8em; color: #666;">Ingresa tu número de WhatsApp para ver tus pedidos en esta tienda.</p>
                <div style="display: flex; gap: 6px; align-items: center; margin-bottom: 6px;">
                    <input type="tel" id="historyPhone" placeholder="Ej: 5512345678" style="flex: 1 1 auto; min-width: 120px; padding: 6px 8px; border-radius: 6px; border: 1px solid #ccc; font-size: 0.8em;">
                    <button type="button" onclick="fetchOrderHistory()" style="flex: 0 0 auto; padding: 6px 10px; border-radius: 6px; border: none; background: #667eea; color: white; font-size: 0.8em; font-weight: 600; cursor: pointer;">🔎 Ver</button>
                </div>
                <div id="orderHistoryResults" style="font-size: 0.8em; color: #555; max-height: 120px; overflow-y: auto;"></div>
            </div>
        </div>
        
        <div id="loadingIndicator" style="text-align: center; padding: 20px; display: none;">
            <p>⏳ Cargando productos...</p>
        </div>

        <div class="search-section" style="padding: 20px; background: #f8f9ff; border-bottom: 2px solid #eee;">
            <div style="display: flex; gap: 10px; flex-wrap: wrap; align-items: center;">
                <input type="text" id="searchInput" placeholder="🔍 Buscar productos..." 
                    style="flex: 1; min-width: 200px; padding: 12px; border: 2px solid #667eea; border-radius: 25px; font-size: 1em; outline: none;">
                <select id="filterCategory" style="padding: 12px; border: 2px solid #667eea; border-radius: 25px; font-size: 1em; outline: none; cursor: pointer;">
                    <option value="">Todas las categorías</option>
                    ${Object.keys(byCategory).map(cat => `<option value="${cat}">${escapeHtml(cat)}</option>`).join('')}
                </select>
                <select id="filterPrice" style="padding: 12px; border: 2px solid #667eea; border-radius: 25px; font-size: 1em; outline: none; cursor: pointer;">
                    <option value="">Todos los precios</option>
                    <option value="0-500">$0 - $500</option>
                    <option value="500-1000">$500 - $1,000</option>
                    <option value="1000-5000">$1,000 - $5,000</option>
                    <option value="5000-999999">$5,000+</option>
                </select>
                <select id="filterStock" style="padding: 12px; border: 2px solid #667eea; border-radius: 25px; font-size: 1em; outline: none; cursor: pointer;">
                    <option value="">Todos</option>
                    <option value="available">Solo disponibles</option>
                    <option value="out">Sin stock</option>
                </select>
                <button onclick="clearFilters()" style="padding: 12px 20px; background: #f0f0f0; border: 2px solid #ddd; border-radius: 25px; cursor: pointer; font-weight: bold;">Limpiar</button>
                <button onclick="toggleDarkMode()" id="darkModeBtn" style="padding: 12px 20px; background: #333; color: white; border: none; border-radius: 25px; cursor: pointer; font-weight: bold;">🌙 Modo Oscuro</button>
            </div>
        </div>

        <div class="categories-section">
            ${categoriesHTML}
        </div>

        <div class="products-section">
            ${productsHTML}
        </div>

        <div class="cart-widget" id="cartWidget" onclick="openCart()" style="display:none;">
            <span>🛒 Carrito</span>
            <span class="cart-count" id="cartCount">0</span>
        </div>

        <div id="cartModal" class="modal">
            <div class="modal-content">
                <div class="modal-header">
                <h2>🛒 Tu Carrito de Compras</h2>
                    <span class="close" onclick="closeCart()">&times;</span>
                </div>
                <div class="modal-body">
                <div id="cartItems" class="cart-items">
                    <div class="empty-cart">
                            <div style="text-align: center; padding: 60px 20px; color: #999;">
                                <div style="font-size: 4em; margin-bottom: 20px;">🛒</div>
                                <p style="font-size: 1.2em; margin-bottom: 10px;">Tu carrito está vacío</p>
                                <p style="font-size: 0.9em; color: #bbb;">Agrega productos para comenzar</p>
                    </div>
                </div>
                    </div>
                    <div class="cart-summary" id="cartSummary" style="display:none;">
                        <div style="border-top: 2px solid #eee; padding-top: 20px; margin-top: 20px;">
                            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
                                <span style="font-size: 1.1em; color: #666;">Subtotal:</span>
                                <span style="font-size: 1.1em; color: #666;" id="subtotalAmount">$0.00</span>
                            </div>
                            <div style="display: flex; justify-content: space-between; align-items: center; padding: 15px; background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); border-radius: 10px; margin-bottom: 10px;">
                                <span style="font-size: 1.4em; font-weight: bold; color: white;">Total:</span>
                                <span style="font-size: 1.4em; font-weight: bold; color: white;" id="totalAmount">$0.00</span>
                            </div>
                            <div id="discountInfo" style="display:none; font-size: 0.9em; color: #555; background: #fff7e6; border-radius: 8px; padding: 10px 12px; margin-bottom: 15px; border: 1px dashed #ffb347;"></div>
                        </div>
                <div class="form-group" id="customerForm" style="display:none;">
                            <h3 style="margin-bottom: 20px; color: #333; font-size: 1.3em;">📋 Información de Entrega</h3>
                            <p style="color: #666; font-size: 0.9em; margin-bottom: 20px; padding: 10px; background: #f8f9ff; border-radius: 8px;">⚠️ Todos los campos marcados con <span style="color: #ff6b6b;">*</span> son obligatorios</p>
                            
                            <label style="display: block; margin-bottom: 8px; color: #555; font-weight: 600;">Nombre completo <span style="color: #ff6b6b;">*</span>:</label>
                            <input type="text" id="customerName" placeholder="Ej: Juan Pérez García" required style="width: 100%; padding: 12px; border: 2px solid #ddd; border-radius: 8px; font-size: 1em; margin-bottom: 15px; transition: border 0.2s; box-sizing: border-box;">
                            
                            <label style="display: block; margin-bottom: 8px; color: #555; font-weight: 600;">Teléfono (WhatsApp) <span style="color: #ff6b6b;">*</span>:</label>
                            <input type="tel" id="customerPhone" placeholder="Ej: 5512345678 (10 dígitos mínimo)" required minlength="10" style="width: 100%; padding: 12px; border: 2px solid #ddd; border-radius: 8px; font-size: 1em; margin-bottom: 15px; transition: border 0.2s; box-sizing: border-box;">
                            
                            <label style="display: block; margin-bottom: 8px; color: #555; font-weight: 600;">Calle y número <span style="color: #ff6b6b;">*</span>:</label>
                            <input type="text" id="customerStreet" placeholder="Ej: Av. Reforma #123" required style="width: 100%; padding: 12px; border: 2px solid #ddd; border-radius: 8px; font-size: 1em; margin-bottom: 15px; transition: border 0.2s; box-sizing: border-box;">
                            
                            <label style="display: block; margin-bottom: 8px; color: #555; font-weight: 600;">Colonia o barrio <span style="color: #ff6b6b;">*</span>:</label>
                            <input type="text" id="customerColony" placeholder="Ej: Centro, Polanco, etc." required style="width: 100%; padding: 12px; border: 2px solid #ddd; border-radius: 8px; font-size: 1em; margin-bottom: 15px; transition: border 0.2s; box-sizing: border-box;">
                            
                            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 15px;">
                                <div>
                                    <label style="display: block; margin-bottom: 8px; color: #555; font-weight: 600;">Ciudad <span style="color: #ff6b6b;">*</span>:</label>
                                    <input type="text" id="customerCity" placeholder="Ej: Ciudad de México" required style="width: 100%; padding: 12px; border: 2px solid #ddd; border-radius: 8px; font-size: 1em; transition: border 0.2s; box-sizing: border-box;">
                </div>
                                <div>
                                    <label style="display: block; margin-bottom: 8px; color: #555; font-weight: 600;">Estado <span style="color: #ff6b6b;">*</span>:</label>
                                    <input type="text" id="customerState" placeholder="Ej: CDMX, Jalisco" required style="width: 100%; padding: 12px; border: 2px solid #ddd; border-radius: 8px; font-size: 1em; transition: border 0.2s; box-sizing: border-box;">
                                </div>
                            </div>
                            
                            <label style="display: block; margin-bottom: 8px; color: #555; font-weight: 600;">Código Postal <span style="color: #ff6b6b;">*</span>:</label>
                            <input type="text" id="customerZipCode" placeholder="Ej: 06000 (4-6 caracteres)" required minlength="4" maxlength="6" style="width: 100%; padding: 12px; border: 2px solid #ddd; border-radius: 8px; font-size: 1em; margin-bottom: 15px; transition: border 0.2s; box-sizing: border-box;">
                            
                            <label style="display: block; margin-bottom: 8px; color: #555; font-weight: 600;">Referencias de la dirección de entrega <span style="color: #ff6b6b;">*</span>:</label>
                            <textarea id="orderNotes" placeholder="Ej: Entre calle X y Y, edificio azul, portón negro, casa de dos pisos, etc. (Ayuda al repartidor a encontrar tu domicilio)" required style="width: 100%; padding: 12px; border: 2px solid #ddd; border-radius: 8px; font-size: 1em; margin-bottom: 20px; min-height: 80px; resize: vertical; transition: border 0.2s; box-sizing: border-box;"></textarea>
                            
                            <p style="color: #999; font-size: 0.85em; margin-top: -15px; margin-bottom: 20px; font-style: italic;">💡 Proporciona referencias claras para facilitar la entrega</p>
                        </div>
                        <div class="btn-group" id="cartActions" style="display:none; gap: 10px;">
                            <button class="btn-secondary" onclick="closeCart()" style="flex: 1; padding: 15px; background: #f0f0f0; color: #333; border: 2px solid #ddd; border-radius: 10px; font-weight: bold; cursor: pointer; font-size: 1em; transition: all 0.3s;">🛍️ Seguir Comprando</button>
                            <button class="btn-primary" onclick="sendOrder()" style="flex: 2; padding: 15px; background: linear-gradient(135deg, #25D366 0%, #1fa855 100%); color: white; border: none; border-radius: 10px; font-weight: bold; cursor: pointer; font-size: 1.1em; transition: all 0.3s; box-shadow: 0 5px 15px rgba(37, 211, 102, 0.3);">📱 Enviar Pedido por WhatsApp</button>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <footer>
            <p>📱 ¿Te gustaría hacer un pedido? Usa nuestro carrito de compras</p>
            <p style="margin-top: 20px; font-size: 0.85em; color: #999;">© 2024 ${safeStoreName} - Todos los derechos reservados</p>
        </footer>
    </div>

    <!-- Lightbox para imágenes -->
    <div id="lightbox" class="lightbox" onclick="closeLightbox()">
        <span class="lightbox-close" onclick="closeLightbox()">&times;</span>
        <div class="lightbox-content" onclick="event.stopPropagation()">
            <img id="lightboxImg" src="" alt="">
            <div id="lightboxNav" style="text-align: center; margin-top: 20px; color: white;"></div>
        </div>
    </div>

    <script>
        // DEFINIR FUNCIONES CRÍTICAS PRIMERO para evitar errores de referencia
        function toggleDarkMode() {
            try {
                document.body.classList.toggle('dark-mode');
                const isDark = document.body.classList.contains('dark-mode');
                localStorage.setItem('darkMode', isDark);
                const btn = document.getElementById('darkModeBtn');
                if (btn) btn.textContent = isDark ? '☀️ Modo Claro' : '🌙 Modo Oscuro';
            } catch(e) { console.error('Error en toggleDarkMode:', e); }
        }
        
        function clearFilters() {
            try {
                const searchInput = document.getElementById('searchInput');
                const filterCategory = document.getElementById('filterCategory');
                const filterPrice = document.getElementById('filterPrice');
                const filterStock = document.getElementById('filterStock');
                if (searchInput) searchInput.value = '';
                if (filterCategory) filterCategory.value = '';
                if (filterPrice) filterPrice.value = '';
                if (filterStock) filterStock.value = '';
                if (typeof filterProducts === 'function') filterProducts();
            } catch(e) { console.error('Error en clearFilters:', e); }
        }
        
        function clearFiltersOnCategorySelect() {
            try {
                const searchInput = document.getElementById('searchInput');
                const filterCategory = document.getElementById('filterCategory');
                const filterPrice = document.getElementById('filterPrice');
                const filterStock = document.getElementById('filterStock');
                if (searchInput) searchInput.value = '';
                if (filterCategory) filterCategory.value = '';
                if (filterPrice) filterPrice.value = '';
                if (filterStock) filterStock.value = '';
                const cards = document.querySelectorAll('.product-card');
                cards.forEach(card => {
                    card.style.display = 'block';
                    card.style.visibility = 'visible';
                });
                const noResultsMsg = document.getElementById('noResults');
                if (noResultsMsg) noResultsMsg.remove();
            } catch(e) { console.error('Error en clearFiltersOnCategorySelect:', e); }
        }
        
        function showCategory(categoryId) {
            try {
                console.log('Mostrando categoría:', categoryId);
                clearFiltersOnCategorySelect();
                
                // Actualizar botones
                document.querySelectorAll('.category-btn').forEach(btn => {
                    btn.classList.remove('active');
                    btn.style.background = 'white';
                    btn.style.color = '#444';
                });
                
                const categoryButtons = document.querySelectorAll('.category-btn');
                categoryButtons.forEach((btn, index) => {
                    const btnCategoryId = 'cat_' + index;
                    if (btnCategoryId === categoryId) {
                        btn.classList.add('active');
                        btn.style.background = '#667eea';
                        btn.style.color = 'white';
                    }
                });
                
                // Ocultar todas las secciones
                const sections = document.querySelectorAll('.category-section');
                sections.forEach(section => { 
                    section.style.display = 'none';
                    section.style.visibility = 'hidden';
                });
                
                // Mostrar la sección seleccionada
                const selected = document.getElementById(categoryId);
                if (selected) {
                    selected.style.display = 'block';
                    selected.style.visibility = 'visible';
                    
                    // Forzar visualización de todos los productos en esta categoría
                    const productsInSection = selected.querySelectorAll('.product-card');
                    productsInSection.forEach(product => {
                        product.style.display = 'block';
                        product.style.visibility = 'visible';
                        product.style.opacity = '1';
                    });
                    
                    // Scroll suave
                    setTimeout(() => {
                        try {
                        selected.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        } catch (e) {
                            selected.scrollIntoView();
                        }
                    }, 50);
                } else {
                    console.error('No se encontró la sección con ID:', categoryId);
                }
            } catch(e) { 
                console.error('Error en showCategory:', e);
                // Fallback: mostrar todas las categorías si hay error
                document.querySelectorAll('.category-section').forEach(section => {
                    section.style.display = 'block';
                });
            }
        }
        
        // Cargar carrito desde localStorage
        const storeId = ${JSON.stringify(store._id ? (typeof store._id === 'object' && store._id.toString ? store._id.toString() : String(store._id)) : '')};
        let cart = [];
        try {
            const cartData = localStorage.getItem('cart_' + storeId);
            cart = cartData ? JSON.parse(cartData) : [];
        } catch(e) {
            console.error('Error cargando carrito:', e);
            cart = [];
        }
        // Optimizar: solo incluir datos necesarios para reducir tamaño del HTML
        let allProducts = ${JSON.stringify(products.map(p => {
            try {
                let productId = '';
                if (p._id) {
                    productId = typeof p._id === 'object' && p._id.toString ? p._id.toString() : String(p._id);
                } else if (p.id) {
                    productId = typeof p.id === 'object' && p.id.toString ? p.id.toString() : String(p.id);
                } else {
                    productId = 'temp_' + Math.random().toString(36).substr(2, 9);
                }
                // Solo primera imagen para reducir tamaño (las demás se cargan bajo demanda)
                const images = Array.isArray(p.images) ? p.images : (Array.isArray(p.imagenes) ? p.imagenes : []);
            const productData = {
                    id: productId,
                    name: String(p.name || p.nombre || 'Producto').substring(0, 100), // Limitar longitud
                price: Number(p.individualPrice || p.precio || p.price || 0),
                    wholesalePrice: Number(p.wholesalePrice || p.precioMayoreo || p.mayoreo || 0),
                category: String(p.category || 'Otros'),
                stock: Number(p.stock || 0),
                    images: images.slice(0, 5), // Máximo 5 imágenes para reducir tamaño
                    description: String(p.description || p.descripcion || '').substring(0, 200), // Reducir de 500 a 200
                    material: String(p.material || '').substring(0, 50), // Reducir de 100 a 50
                    size: String(p.size || p.medida || ''),
                    weight: String(p.weight || '').substring(0, 30) // Reducir de 50 a 30
            };
            return productData;
            } catch(err) {
                console.error('Error mapeando producto:', err);
                return null;
            }
        }).filter(p => p !== null))};
        let currentLightboxImages = [];
        let currentLightboxIndex = 0;
        
        // Cargar modo oscuro desde localStorage
        if (localStorage.getItem('darkMode') === 'true') {
            document.body.classList.add('dark-mode');
            const btn = document.getElementById('darkModeBtn');
            if (btn) btn.textContent = '☀️ Modo Claro';
        }
        const DEFAULT_COUNTRY_CODE = '52';
        const SUPPORT_PHONE = ${JSON.stringify(process.env.SUPPORT_PHONE || '')};
        const storePhoneRaw = ${JSON.stringify(store.phone ? store.phone.replace(/\D/g, '') : '')};
        function normalizePhone(phone) {
            const digits = (phone || '').replace(/[^0-9]/g, '');
            if (!digits) return '';
            if (digits.length <= 10) return DEFAULT_COUNTRY_CODE + digits;
            return digits;
        }
        const storePhone = normalizePhone(storePhoneRaw);
        const supportPhone = normalizePhone(SUPPORT_PHONE);
        const targetPhone = storePhone || supportPhone;
        const storeName = ${JSON.stringify(String(store.name || 'Tienda'))};

        function addToCart(productId, productName, price) {
            try {
                console.log('addToCart llamado:', { productId, productName, price, cartLength: cart.length });
                
                if (!productId || !productName) {
                    alert('Error: Datos del producto incompletos');
                    return;
                }
                
                const priceNum = parseFloat(price);
                if (isNaN(priceNum) || priceNum <= 0) {
                    alert('Error: Precio inválido');
                    return;
                }
                
                // Buscar datos completos del producto para obtener también el precio de mayoreo
                let wholesalePriceNum = 0;
                try {
                    if (Array.isArray(allProducts)) {
                        const prod = allProducts.find(p => String(p.id) === String(productId));
                        if (prod && prod.wholesalePrice && !isNaN(prod.wholesalePrice)) {
                            wholesalePriceNum = Number(prod.wholesalePrice);
                        }
                    }
                } catch (e) {
                    console.warn('No se pudo obtener wholesalePrice para el producto', productId, e);
                }
                
                const existingItem = cart.find(item => item.id === String(productId));
            if (existingItem) {
                existingItem.quantity += 1;
            } else {
                    cart.push({ 
                        id: String(productId), 
                        name: String(productName), 
                        price: priceNum,              // precio menudeo
                        wholesalePrice: wholesalePriceNum, // precio mayoreo (0 si no aplica)
                        quantity: 1 
                    });
                }
                
            saveCart();
            updateCart();
            showNotification('✅ Producto agregado al carrito');
            } catch(e) {
                console.error('Error en addToCart:', e);
                alert('Error al agregar producto al carrito: ' + e.message);
            }
        }
        
        // Las funciones se asignarán a window después de definirlas todas
        
        function saveCart() {
            localStorage.setItem('cart_' + storeId, JSON.stringify(cart));
        }
        
        function showNotification(message) {
            const notification = document.createElement('div');
            notification.textContent = message;
            notification.style.cssText = 'position: fixed; top: 20px; right: 20px; background: #25D366; color: white; padding: 15px 20px; border-radius: 10px; box-shadow: 0 5px 15px rgba(0,0,0,0.3); z-index: 10000; animation: slideIn 0.3s ease;';
            document.body.appendChild(notification);
            setTimeout(() => {
                notification.style.animation = 'slideOut 0.3s ease';
                setTimeout(() => notification.remove(), 300);
            }, 2000);
        }
        
        // toggleDarkMode ya está definida al principio del script
        
        function filterProducts() {
            try {
                const searchInput = document.getElementById('searchInput');
                const filterCategory = document.getElementById('filterCategory');
                const filterPrice = document.getElementById('filterPrice');
                const filterStock = document.getElementById('filterStock');
                
                if (!searchInput || !filterCategory || !filterPrice || !filterStock) {
                    console.error('Elementos de filtro no encontrados');
                    return;
                }
                
                const searchTerm = (searchInput.value || '').toLowerCase().trim();
                const categoryFilter = filterCategory.value || '';
                const priceFilter = filterPrice.value || '';
                const stockFilter = filterStock.value || '';
                
                // Verificar si hay filtros activos
                const hasFilters = searchTerm || categoryFilter || priceFilter || stockFilter;
                
                // Si hay filtros, mostrar todas las secciones de categorías
                const categorySections = document.querySelectorAll('.category-section');
                if (hasFilters) {
                    categorySections.forEach(section => {
                        section.style.display = 'block';
                    });
                }
                
                // Aplicar filtros a todas las tarjetas de productos
            const cards = document.querySelectorAll('.product-card');
            let visibleCount = 0;
                const categoryVisibility = {};
            
            cards.forEach(card => {
                    const name = (card.getAttribute('data-name') || '').toLowerCase();
                const category = card.getAttribute('data-category') || '';
                const price = parseFloat(card.getAttribute('data-price') || 0);
                const stock = parseInt(card.getAttribute('data-stock') || 0);
                    
                    // Obtener todos los datos buscables
                    const searchableText = (card.getAttribute('data-searchable') || '').toLowerCase();
                    const description = (card.getAttribute('data-description') || '').toLowerCase();
                    const material = (card.getAttribute('data-material') || '').toLowerCase();
                
                let visible = true;
                
                    // Filtro de búsqueda mejorado - busca en múltiples campos y por palabras individuales
                    if (searchTerm) {
                        const searchWords = searchTerm.split(/\s+/).filter(w => w.length > 0);
                        let matches = false;
                        
                        if (searchWords.length > 0) {
                            // Buscar si todas las palabras están en algún campo
                            const allWordsMatch = searchWords.every(word => {
                                return searchableText.includes(word) || 
                                       name.includes(word) || 
                                       description.includes(word) || 
                                       material.includes(word) ||
                                       category.toLowerCase().includes(word);
                            });
                            
                            // También buscar la frase completa
                            const phraseMatch = searchableText.includes(searchTerm) || 
                                              name.includes(searchTerm) || 
                                              description.includes(searchTerm) || 
                                              material.includes(searchTerm);
                            
                            matches = allWordsMatch || phraseMatch;
                        }
                        
                        if (!matches) {
                    visible = false;
                        }
        }
                
                // Filtro de categoría
                if (categoryFilter && category !== categoryFilter) {
                    visible = false;
                }
                
                // Filtro de precio
                if (priceFilter) {
                    const [min, max] = priceFilter.split('-').map(Number);
                        if (isNaN(min) || isNaN(max)) {
                            console.error('Error en rango de precio:', priceFilter);
                        } else {
                    if (price < min || price > max) {
                        visible = false;
                            }
                    }
                }
                
                // Filtro de stock
                if (stockFilter === 'available' && stock === 0) {
                    visible = false;
                } else if (stockFilter === 'out' && stock > 0) {
                    visible = false;
                }
                
                    // Aplicar visibilidad
                card.style.display = visible ? 'block' : 'none';
                    card.style.visibility = visible ? 'visible' : 'hidden';
                    
                    if (visible) {
                        visibleCount++;
                        // Marcar que esta categoría tiene productos visibles
                        if (!categoryVisibility[category]) {
                            categoryVisibility[category] = true;
                        }
                    }
                });
                
                // Si hay filtros activos, ocultar secciones de categorías vacías
                if (hasFilters) {
                    categorySections.forEach(section => {
                        const sectionCategory = section.querySelector('h2')?.textContent || '';
                        const hasVisibleProducts = section.querySelectorAll('.product-card[style*="display: block"]').length > 0;
                        
                        if (!hasVisibleProducts) {
                            section.style.display = 'none';
                        } else {
                            section.style.display = 'block';
                        }
                    });
                }
            
            // Mostrar mensaje si no hay resultados
            let noResultsMsg = document.getElementById('noResults');
                if (visibleCount === 0 && hasFilters) {
                if (!noResultsMsg) {
                    noResultsMsg = document.createElement('div');
                    noResultsMsg.id = 'noResults';
                        noResultsMsg.style.cssText = 'text-align: center; padding: 40px; color: #999; font-size: 1.2em; grid-column: 1 / -1;';
                    noResultsMsg.textContent = '🔍 No se encontraron productos con esos filtros';
                    const productsSection = document.querySelector('.products-section');
                    if (productsSection) {
                        productsSection.appendChild(noResultsMsg);
                    }
                }
            } else if (noResultsMsg) {
                noResultsMsg.remove();
                }
                
                console.log('Filtros aplicados:', { searchTerm, categoryFilter, priceFilter, stockFilter, visibleCount });
            } catch(e) {
                console.error('Error en filterProducts:', e);
            }
        }
        
        // clearFiltersOnCategorySelect y clearFilters ya están definidas al principio del script
        
        function openLightbox(imageSrc, productName, images = []) {
            try {
                console.log('openLightbox llamado:', { imageSrc, productName, imagesLength: images.length });
                
                // Asegurar que images sea un array
                if (!Array.isArray(images)) {
                    images = images ? [images] : [];
                }
                
            currentLightboxImages = images.length > 0 ? images : [imageSrc];
            currentLightboxIndex = currentLightboxImages.indexOf(imageSrc);
            if (currentLightboxIndex === -1) currentLightboxIndex = 0;
            
            const lightbox = document.getElementById('lightbox');
            const lightboxImg = document.getElementById('lightboxImg');
            const lightboxNav = document.getElementById('lightboxNav');
                
                if (!lightbox) {
                    console.error('Lightbox no encontrado en el DOM');
                    alert('Error: No se pudo abrir la imagen');
                    return;
                }
                
                if (!lightboxImg) {
                    console.error('lightboxImg no encontrado en el DOM');
                    alert('Error: No se pudo abrir la imagen');
                    return;
                }
            
            lightboxImg.src = currentLightboxImages[currentLightboxIndex];
                lightboxImg.alt = productName || 'Imagen del producto';
            
                if (currentLightboxImages.length > 1 && lightboxNav) {
                lightboxNav.innerHTML = 
                        '<button onclick="event.stopPropagation(); prevImage();" style="padding: 10px 20px; margin: 0 10px; background: rgba(255,255,255,0.2); color: white; border: none; border-radius: 5px; cursor: pointer;">← Anterior</button>' +
                    '<span style="margin: 0 10px;">' + (currentLightboxIndex + 1) + ' / ' + currentLightboxImages.length + '</span>' +
                        '<button onclick="event.stopPropagation(); nextImage();" style="padding: 10px 20px; margin: 0 10px; background: rgba(255,255,255,0.2); color: white; border: none; border-radius: 5px; cursor: pointer;">Siguiente →</button>';
                } else if (lightboxNav) {
                lightboxNav.innerHTML = '';
            }
            
            lightbox.style.display = 'block';
                console.log('Lightbox abierto correctamente');
            } catch(e) {
                console.error('Error en openLightbox:', e);
                alert('Error al abrir la imagen: ' + e.message);
            }
        }
        
        function closeLightbox() {
            try {
                const lightbox = document.getElementById('lightbox');
                if (lightbox) {
                    lightbox.style.display = 'none';
                }
            } catch(e) {
                console.error('Error en closeLightbox:', e);
            }
        }
        
        function prevImage() {
            try {
            if (currentLightboxImages.length > 1) {
                currentLightboxIndex = (currentLightboxIndex - 1 + currentLightboxImages.length) % currentLightboxImages.length;
                    const lightboxImg = document.getElementById('lightboxImg');
                const nav = document.getElementById('lightboxNav');
                    if (lightboxImg) {
                        lightboxImg.src = currentLightboxImages[currentLightboxIndex];
                    }
                    if (nav) {
                nav.innerHTML = 
                    '<button onclick="event.stopPropagation(); prevImage()" style="padding: 10px 20px; margin: 0 10px; background: rgba(255,255,255,0.2); color: white; border: none; border-radius: 5px; cursor: pointer;">← Anterior</button>' +
                    '<span style="margin: 0 10px;">' + (currentLightboxIndex + 1) + ' / ' + currentLightboxImages.length + '</span>' +
                    '<button onclick="event.stopPropagation(); nextImage()" style="padding: 10px 20px; margin: 0 10px; background: rgba(255,255,255,0.2); color: white; border: none; border-radius: 5px; cursor: pointer;">Siguiente →</button>';
                    }
                }
            } catch(e) {
                console.error('Error en prevImage:', e);
            }
        }
        
        function nextImage() {
            try {
            if (currentLightboxImages.length > 1) {
                currentLightboxIndex = (currentLightboxIndex + 1) % currentLightboxImages.length;
                    const lightboxImg = document.getElementById('lightboxImg');
                const nav = document.getElementById('lightboxNav');
                    if (lightboxImg) {
                        lightboxImg.src = currentLightboxImages[currentLightboxIndex];
                    }
                    if (nav) {
                nav.innerHTML = 
                    '<button onclick="event.stopPropagation(); prevImage()" style="padding: 10px 20px; margin: 0 10px; background: rgba(255,255,255,0.2); color: white; border: none; border-radius: 5px; cursor: pointer;">← Anterior</button>' +
                    '<span style="margin: 0 10px;">' + (currentLightboxIndex + 1) + ' / ' + currentLightboxImages.length + '</span>' +
                    '<button onclick="event.stopPropagation(); nextImage()" style="padding: 10px 20px; margin: 0 10px; background: rgba(255,255,255,0.2); color: white; border: none; border-radius: 5px; cursor: pointer;">Siguiente →</button>';
                    }
                }
            } catch(e) {
                console.error('Error en nextImage:', e);
            }
        }
        
        // Asegurar que todas las funciones estén disponibles globalmente DESPUÉS de definirlas
        window.showCategory = showCategory;
        window.addToCart = addToCart;
        window.openLightbox = openLightbox;
        window.closeLightbox = closeLightbox;
        window.showProductDetails = showProductDetails;
        window.prevImage = prevImage;
        window.nextImage = nextImage;
        window.clearFilters = clearFilters;
        window.toggleDarkMode = toggleDarkMode;
        window.updateCart = updateCart;
        window.changeQuantity = changeQuantity;
        window.removeFromCart = removeFromCart;
        window.openCart = openCart;
        window.closeCart = closeCart;
        window.sendOrder = sendOrder;
        
        // Verificar que todas las funciones críticas estén definidas
        console.log('Funciones disponibles:', {
            showCategory: typeof showCategory,
            addToCart: typeof addToCart,
            openLightbox: typeof openLightbox,
            showProductDetails: typeof showProductDetails,
            prevImage: typeof prevImage,
            nextImage: typeof nextImage
        });
        
        function showProductDetails(productId) {
            try {
            const product = allProducts.find(p => p.id === productId);
                if (!product) {
                    console.error('Producto no encontrado:', productId);
                    return;
                }
            
            let details = '📦 *' + product.name + '*\\n\\n';
            if (product.description) details += product.description + '\\n\\n';
            if (product.material) details += '💎 Material: ' + product.material + '\\n';
                if (product.size) details += '📏 Medida: ' + product.size + '\\n';
            if (product.weight) details += '⚖️ Peso: ' + product.weight + 'g\\n';
                details += '💰 Precio Menudeo: $' + product.price.toFixed(2) + '\\n';
                if (product.wholesalePrice && product.wholesalePrice > 0) {
                    details += '🏷️ Precio Mayoreo: $' + product.wholesalePrice.toFixed(2) + '\\n';
                }
            
            alert(details);
            } catch(e) {
                console.error('Error en showProductDetails:', e);
                alert('Error al mostrar detalles del producto');
            }
        }

        function updateCart() {
            try {
            const cartWidget = document.getElementById('cartWidget');
            const cartCount = document.getElementById('cartCount');
            const cartItems = document.getElementById('cartItems');
                const cartSummary = document.getElementById('cartSummary');
            const totalAmount = document.getElementById('totalAmount');
                const subtotalAmount = document.getElementById('subtotalAmount');
            const cartActions = document.getElementById('cartActions');
            const customerForm = document.getElementById('customerForm');
                const discountInfo = document.getElementById('discountInfo');

                if (cartCount) {
            cartCount.textContent = cart.length;
                    // Animación cuando cambia el contador
                    cartCount.style.animation = 'none';
                    setTimeout(() => {
                        cartCount.style.animation = 'pulse 0.3s ease';
                    }, 10);
                }

            if (cart.length > 0) {
                    if (cartWidget) cartWidget.style.display = 'flex';
                let html = '';
                    let totalMenudeo = 0;
                    let totalMayoreo = 0;
                    
                cart.forEach((item, index) => {
                        const precioMenudeo = item.price || 0;
                        
                        // Asegurarnos de tener el precio de mayoreo aunque el carrito sea viejo
                        let precioMayoreo = item.wholesalePrice && item.wholesalePrice > 0 ? item.wholesalePrice : 0;
                        if (precioMayoreo === 0 && Array.isArray(allProducts)) {
                            try {
                                const prod = allProducts.find(p => String(p.id) === String(item.id));
                                if (prod && prod.wholesalePrice && !isNaN(prod.wholesalePrice)) {
                                    precioMayoreo = Number(prod.wholesalePrice);
                                }
                            } catch (e) {
                                console.warn('No se pudo obtener wholesalePrice desde allProducts para item', item.id, e);
                            }
                        }
                        if (!precioMayoreo || precioMayoreo <= 0) {
                            precioMayoreo = precioMenudeo;
                        }
                        
                        const subtotalMenudeo = precioMenudeo * item.quantity;
                        const subtotalMayoreo = precioMayoreo * item.quantity;
                        
                        totalMenudeo += subtotalMenudeo;
                        totalMayoreo += subtotalMayoreo;
                        
                        const safeName = (item.name || 'Producto').replace(/'/g, '&#39;').replace(/"/g, '&quot;');
                    html += '<div class="cart-item">'
                         +   '<div class="cart-item-info">'
                             +     '<div class="cart-item-name">' + safeName + '</div>'
                             +     '<div class="cart-item-price" data-index="' + index + '"></div>'
                             +     '<div class="cart-item-subtotal" data-index="' + index + '"></div>'
                         +   '</div>'
                         +   '<div class="quantity-control">'
                             +     '<button class="quantity-btn" data-index="' + index + '" data-action="decrease">−</button>'
                             +     '<span class="quantity-display">' + item.quantity + '</span>'
                             +     '<button class="quantity-btn" data-index="' + index + '" data-action="increase">+</button>'
                             +     '<span class="remove-btn" data-index="' + index + '" title="Eliminar">🗑️</span>'
                         +   '</div>'
                         + '</div>';
                });
                    
                    const aplicaMayoreo = totalMenudeo >= 500;
                    const total = aplicaMayoreo ? totalMayoreo : totalMenudeo;
                    
                    if (cartItems) {
                cartItems.innerHTML = html;
                        // Actualizar los textos de precio/subtotal por producto
                        cart.forEach((item, index) => {
                            const precioMenudeo = item.price || 0;
                            
                            let precioMayoreo = item.wholesalePrice && item.wholesalePrice > 0 ? item.wholesalePrice : 0;
                            if (precioMayoreo === 0 && Array.isArray(allProducts)) {
                                try {
                                    const prod = allProducts.find(p => String(p.id) === String(item.id));
                                    if (prod && prod.wholesalePrice && !isNaN(prod.wholesalePrice)) {
                                        precioMayoreo = Number(prod.wholesalePrice);
                                    }
                                } catch (e) {
                                    console.warn('No se pudo obtener wholesalePrice desde allProducts para item', item.id, e);
                                }
                            }
                            if (!precioMayoreo || precioMayoreo <= 0) {
                                precioMayoreo = precioMenudeo;
                            }
                            const precioActual = aplicaMayoreo ? precioMayoreo : precioMenudeo;
                            const subtotalActual = precioActual * item.quantity;
                            
                            const priceEl = cartItems.querySelector('.cart-item-price[data-index=\"' + index + '\"]');
                            const subtotalEl = cartItems.querySelector('.cart-item-subtotal[data-index=\"' + index + '\"]');
                            
                            if (priceEl) {
                                if (aplicaMayoreo && item.wholesalePrice && item.wholesalePrice > 0) {
                                    priceEl.textContent = '🏷️ Mayoreo: $' + precioActual.toFixed(2) + ' c/u';
            } else {
                                    priceEl.textContent = '💰 Menudeo: $' + precioActual.toFixed(2) + ' c/u';
                                }
                            }
                            if (subtotalEl) {
                                subtotalEl.textContent = 'Subtotal: $' + subtotalActual.toFixed(2);
                            }
                        });
                    }
                    
                    if (totalAmount) totalAmount.textContent = '$' + total.toFixed(2);
                    if (subtotalAmount) subtotalAmount.textContent = '$' + total.toFixed(2);
                    if (cartSummary) cartSummary.style.display = 'block';
                    if (cartActions) cartActions.style.display = 'flex';
                    if (customerForm) customerForm.style.display = 'block';
                    
                    // Mostrar información de mayoreo
                    if (discountInfo) {
                        if (aplicaMayoreo) {
                            discountInfo.innerHTML = '✅ <strong>Precios de mayoreo aplicados</strong> (compra igual o mayor a $500)';
                            discountInfo.style.display = 'block';
                        } else {
                            const faltante = 500 - totalMenudeo;
                            discountInfo.innerHTML = 'ℹ️ Si tu compra es de <strong>$500 o más</strong>, se aplican precios de mayoreo. Te faltan $' + faltante.toFixed(2) + ' para llegar.';
                            discountInfo.style.display = 'block';
                        }
                    }
                    
                    // Agregar event listeners a los botones de cantidad y eliminar
                    document.querySelectorAll('.quantity-btn').forEach(btn => {
                        btn.addEventListener('click', function() {
                            const index = parseInt(this.getAttribute('data-index'));
                            const action = this.getAttribute('data-action');
                            changeQuantity(index, action === 'increase' ? 1 : -1);
                        });
                    });
                    
                    document.querySelectorAll('.remove-btn').forEach(btn => {
                        btn.addEventListener('click', function() {
                            const index = parseInt(this.getAttribute('data-index'));
                            removeFromCart(index);
                        });
                    });
                } else {
                    if (cartWidget) cartWidget.style.display = 'none';
                    if (cartItems) {
                        cartItems.innerHTML = '<div class="empty-cart"><div style="text-align: center; padding: 60px 20px; color: #999;"><div style="font-size: 4em; margin-bottom: 20px;">🛒</div><p style="font-size: 1.2em; margin-bottom: 10px;">Tu carrito está vacío</p><p style="font-size: 0.9em; color: #bbb;">Agrega productos para comenzar</p></div></div>';
                    }
                    if (cartSummary) cartSummary.style.display = 'none';
                    if (cartActions) cartActions.style.display = 'none';
                    if (customerForm) customerForm.style.display = 'none';
                    if (discountInfo) discountInfo.style.display = 'none';
                }
            } catch(e) {
                console.error('Error en updateCart:', e);
            }
        }

        function changeQuantity(index, change) {
            try {
                if (index < 0 || index >= cart.length) {
                    console.error('Índice de carrito inválido:', index);
                    return;
                }
            cart[index].quantity += change;
            if (cart[index].quantity <= 0) {
                removeFromCart(index);
            } else {
                saveCart();
                updateCart();
                }
            } catch(e) {
                console.error('Error en changeQuantity:', e);
                alert('Error al cambiar cantidad');
            }
        }

        function removeFromCart(index) {
            try {
                if (index < 0 || index >= cart.length) {
                    console.error('Índice de carrito inválido:', index);
                    return;
                }
            cart.splice(index, 1);
            saveCart();
            updateCart();
            } catch(e) {
                console.error('Error en removeFromCart:', e);
                alert('Error al eliminar producto');
            }
        }

        function openCart() {
            try {
                const modal = document.getElementById('cartModal');
                if (modal) {
                    modal.style.display = 'block';
                }
            } catch(e) {
                console.error('Error en openCart:', e);
            }
        }

        function closeCart() {
            try {
                const modal = document.getElementById('cartModal');
                if (modal) {
                    modal.style.display = 'none';
                }
            } catch(e) {
                console.error('Error en closeCart:', e);
            }
        }

        async function sendOrder() {
            if (cart.length === 0) {
                alert('⚠️ Tu carrito está vacío');
                return;
            }
            
            // Obtener todos los campos del formulario
            const name = (document.getElementById('customerName')?.value || '').trim();
            const phone = (document.getElementById('customerPhone')?.value || '').trim();
            const street = (document.getElementById('customerStreet')?.value || '').trim();
            const colony = (document.getElementById('customerColony')?.value || '').trim();
            const city = (document.getElementById('customerCity')?.value || '').trim();
            const state = (document.getElementById('customerState')?.value || '').trim();
            const zipCode = (document.getElementById('customerZipCode')?.value || '').trim();
            const notes = (document.getElementById('orderNotes')?.value || '').trim();

            // Validar campos obligatorios
            const errors = [];
            if (!name || name.length < 3) {
                errors.push('• Nombre completo (mínimo 3 caracteres)');
            }
            if (!phone || phone.replace(/\D/g, '').length < 10) {
                errors.push('• Teléfono (mínimo 10 dígitos)');
            }
            if (!street || street.length < 5) {
                errors.push('• Calle y número (mínimo 5 caracteres)');
            }
            if (!colony || colony.length < 3) {
                errors.push('• Colonia o barrio (mínimo 3 caracteres)');
            }
            if (!city || city.length < 3) {
                errors.push('• Ciudad (mínimo 3 caracteres)');
            }
            if (!state || state.length < 2) {
                errors.push('• Estado (mínimo 2 caracteres)');
            }
            // Validación más flexible para código postal (4-6 caracteres, puede ser alfanumérico)
            if (!zipCode || zipCode.length < 4 || zipCode.length > 6) {
                errors.push('• Código Postal (debe tener entre 4 y 6 caracteres)');
            }
            if (!notes || notes.length < 10) {
                errors.push('• Referencias de la dirección (mínimo 10 caracteres para ayudar al repartidor)');
            }

            if (errors.length > 0) {
                alert('⚠️ Por favor completa correctamente los siguientes campos obligatorios:\\n\\n' + errors.join('\\n'));
                return;
            }
            
            // Construir dirección completa
            const address = street + ', ' + colony + ', ' + city + ', ' + state + ', CP ' + zipCode;
            
            // Validar y normalizar teléfono
            const phoneDigits = (phone || '').replace(/\\D/g, '');
            if (phoneDigits.length < 10) {
                showNotification('⚠️ Ingresa un número de WhatsApp válido (mínimo 10 dígitos)');
                return;
            }
            const customerPhone = phoneDigits.length <= 10 ? DEFAULT_COUNTRY_CODE + phoneDigits : phoneDigits;

            // Escapar valores para evitar problemas con caracteres especiales
            function escapeForMessage(str) {
                if (!str) return '';
                return String(str).replace(/'/g, '').replace(/"/g, '').replace(/\\\\/g, '').replace(/\\n/g, ' ').replace(/\\r/g, '');
            }
            const safeStoreName = escapeForMessage(storeName);
            const safeName = escapeForMessage(name);
            const safeAddress = escapeForMessage(address);
            const safeNotes = notes ? escapeForMessage(notes) : '';
            
            // ===========================
            // CALCULAR PRECIOS CON MAYOREO
            // ===========================
            let totalMenudeo = 0;
            let totalMayoreo = 0;
            const normalizedCart = cart.map(item => {
                const basePrice = item.price || 0; // precio menudeo que se guardó originalmente
                let wholesalePrice = item.wholesalePrice && item.wholesalePrice > 0 ? item.wholesalePrice : 0;
                
                // Si no tenemos wholesalePrice en el carrito (carritos viejos), intentar obtenerlo desde allProducts
                if (!wholesalePrice && Array.isArray(allProducts)) {
                    try {
                        const prod = allProducts.find(p => String(p.id) === String(item.id));
                        if (prod && prod.wholesalePrice && !isNaN(prod.wholesalePrice)) {
                            wholesalePrice = Number(prod.wholesalePrice);
                        }
                    } catch (e) {
                        console.warn('No se pudo obtener wholesalePrice desde allProducts para item', item.id, e);
                    }
                }
                
                if (!wholesalePrice || wholesalePrice <= 0) {
                    wholesalePrice = basePrice;
                }
                
                const subtotalMenudeo = basePrice * item.quantity;
                const subtotalMayoreo = wholesalePrice * item.quantity;
                
                totalMenudeo += subtotalMenudeo;
                totalMayoreo += subtotalMayoreo;
                
                return {
                    ...item,
                    priceMenudeo: basePrice,
                    priceMayoreo: wholesalePrice
                };
            });
            
            const aplicaMayoreo = totalMenudeo >= 500;
            const totalFinal = aplicaMayoreo ? totalMayoreo : totalMenudeo;
            
            let message = '*NUEVO PEDIDO - ' + safeStoreName + '*';
            message += String.fromCharCode(10) + String.fromCharCode(10);
            message += '*Cliente:* ' + safeName + String.fromCharCode(10);
            message += '*Teléfono:* +' + customerPhone + String.fromCharCode(10);
            message += '*Dirección:* ' + safeAddress + String.fromCharCode(10);
            if (safeNotes) {
                message += '*Referencias:* ' + safeNotes + String.fromCharCode(10);
            }
            message += String.fromCharCode(10);
            if (aplicaMayoreo) {
                message += '*Modo de precios:* 🏷️ Mayoreo aplicado (compra ≥ $500)' + String.fromCharCode(10);
            } else {
                const faltante = 500 - totalMenudeo;
                message += '*Modo de precios:* 💰 Menudeo (faltan $' + faltante.toFixed(2) + ' para mayoreo)' + String.fromCharCode(10);
            }
            message += String.fromCharCode(10);
            message += '*Productos:*' + String.fromCharCode(10);

            normalizedCart.forEach(item => {
                const unitPrice = aplicaMayoreo ? item.priceMayoreo : item.priceMenudeo;
                const subtotal = unitPrice * item.quantity;
                const safeItemName = escapeForMessage(item.name);
                const etiqueta = (aplicaMayoreo && item.priceMayoreo && item.priceMayoreo !== item.priceMenudeo) ? ' (mayoreo)' : '';
                message += '• ' + safeItemName + etiqueta + ' x' + item.quantity + ' = $' + subtotal.toFixed(2) + String.fromCharCode(10);
            });
            message += String.fromCharCode(10) + '*Total: $' + totalFinal.toFixed(2) + '*';
            message += String.fromCharCode(10);
            if (safeNotes) {
                message += String.fromCharCode(10) + '*Notas:* ' + safeNotes + String.fromCharCode(10);
            }

            let orderNumber = null;
            try {
                // Construir objeto de dirección completo
                const addressData = {
                    street,
                    colony,
                    city,
                    state,
                    zipCode,
                    fullAddress: address,
                    references: notes
                };
                
                // Usar el storeId del catálogo que el cliente está viendo (de la URL)
                const payload = {
                    storeId: storeId, // El storeId del catálogo que el cliente está viendo
                    customerInfo: {
                        name: name,
                    phone: customerPhone,
                        address: address, // Dirección completa
                        notes: notes || '', // Referencias
                        addressData: addressData || undefined // Datos estructurados (si existen)
                    },
                        items: normalizedCart.map(item => {
                            const unitPrice = aplicaMayoreo ? item.priceMayoreo : item.priceMenudeo;
                            return {
                                id: item.id,
                                name: item.name,
                                price: unitPrice,
                                quantity: item.quantity
                            };
                    }),
                    source: 'web_catalog' // Indicar que viene del catálogo web
                };
                
                console.log('📦 Creando pedido desde catálogo web con storeId:', storeId);
                const resp = await fetch('/api/orders', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const data = await resp.json();
                if (!data.success) {
                    alert('⚠️ No se pudo guardar el pedido. Intenta de nuevo.');
                    return;
                }
                orderNumber = data.orderNumber;
            } catch (err) {
                console.error('Error guardando pedido:', err);
                alert('⚠️ No se pudo guardar el pedido. Intenta de nuevo.');
                return;
            }

            if (orderNumber) {
                message = '*FOLIO:* #' + orderNumber + String.fromCharCode(10) + message;
            }

            cart = [];
            saveCart();
            updateCart();
            closeCart();
            showNotification('✅ Pedido guardado con folio ' + (orderNumber || '') + '. En unos momentos te contactaremos por WhatsApp con la información de pago.');
        }

        async function fetchOrderHistory() {
            try {
                const input = document.getElementById('historyPhone');
                const resultsDiv = document.getElementById('orderHistoryResults');
                if (!input || !resultsDiv) return;
                
                const raw = (input.value || '').trim();
                const digits = raw.replace(/[^0-9]/g, '');
                if (!digits || digits.length < 10) {
                    resultsDiv.innerHTML = '<span style="color:#d9534f;">⚠️ Ingresa un número válido (mínimo 10 dígitos).</span>';
                    return;
                }
                
                resultsDiv.innerHTML = '⏳ Buscando pedidos...';
                
                const body = {
                    phone: digits,
                    storeId: storeId || null
                };
                
                const resp = await fetch('/api/orders/history', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(body)
                });
                
                const data = await resp.json();
                if (!data.success) {
                    resultsDiv.innerHTML = '<span style="color:#d9534f;">⚠️ No se pudieron consultar los pedidos. Intenta de nuevo más tarde.</span>';
                    return;
                }
                
                const orders = data.orders || [];
                if (orders.length === 0) {
                    resultsDiv.innerHTML = '<span style="color:#999;">No se encontraron pedidos para este número en esta tienda.</span>';
                    return;
                }
                
                let html = '';
                orders.forEach((o) => {
                    const fecha = o.createdAt ? new Date(o.createdAt) : null;
                    const fechaStr = fecha ? fecha.toLocaleDateString('es-MX', { year: 'numeric', month: 'short', day: 'numeric' }) : '';
                    const horaStr = fecha ? fecha.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }) : '';
                    html += '<div style="padding:8px 6px; border-bottom:1px solid #e0e3ff;">'
                         +  '<div style="font-weight:600;">Folio #' + (o.orderNumber || o._id) + '</div>'
                         +  '<div style="font-size:0.8em; color:#777;">' + (fechaStr ? (fechaStr + ' ' + horaStr) : '') + '</div>'
                         +  '<div style="font-size:0.85em; margin-top:4px;">Total: $' + (o.total || 0).toFixed(2) + '</div>'
                         +  '<div style="font-size:0.8em; color:#666;">Estado: ' + (o.status || 'pendiente') + '</div>'
                         +  '</div>';
                });
                
                resultsDiv.innerHTML = html;
            } catch (e) {
                console.error('Error consultando historial de pedidos:', e);
                const resultsDiv = document.getElementById('orderHistoryResults');
                if (resultsDiv) {
                    resultsDiv.innerHTML = '<span style="color:#d9534f;">⚠️ Error al consultar el historial. Intenta más tarde.</span>';
                }
            }
        }

        // Cargar carrito al iniciar
        updateCart();

        // showCategory ya está definida al principio del script

        // Ocultar indicador de carga cuando todo esté listo
        window.addEventListener('load', () => {
            try {
                const loadingIndicator = document.getElementById('loadingIndicator');
                if (loadingIndicator) {
                    loadingIndicator.style.display = 'none';
                }
                
                // Verificar que hay productos
                const productCards = document.querySelectorAll('.product-card');
                console.log('Total de productos en DOM:', productCards.length);
                
                if (productCards.length === 0) {
                    console.error('❌ No se encontraron productos en el DOM');
                    document.body.innerHTML += '<div style="text-align: center; padding: 40px; color: #ff6b6b;"><h2>❌ No se pudieron cargar los productos</h2><p>Por favor, recarga la página</p></div>';
                } else {
                    console.log('✅ Productos cargados correctamente');
                }
                
                // Event listeners para botones de agregar al carrito usando delegación de eventos
                document.addEventListener('click', function(e) {
                    if (e.target && e.target.classList.contains('add-btn')) {
                        const productId = e.target.getAttribute('data-product-id');
                        const productName = e.target.getAttribute('data-product-name');
                        const productPrice = parseFloat(e.target.getAttribute('data-product-price'));
                        if (productId && productName && !isNaN(productPrice)) {
                            addToCart(productId, productName, productPrice);
                        }
                    }
                    
                    // Event listener para abrir lightbox al hacer clic en la imagen del producto
                    const productImage = e.target.closest('.product-image');
                    if (productImage) {
                        const imageSrc = productImage.getAttribute('data-image-src');
                        const productName = productImage.getAttribute('data-product-name');
                        const imagesArrayStr = productImage.getAttribute('data-images-array');
                        
                        if (imageSrc) {
                            let imagesArray = [];
                            try {
                                if (imagesArrayStr) {
                                    imagesArray = JSON.parse(imagesArrayStr);
                                }
                            } catch(err) {
                                console.error('Error parseando array de imágenes:', err);
                                imagesArray = [imageSrc];
                            }
                            
                            if (typeof openLightbox === 'function') {
                                openLightbox(imageSrc, productName || 'Imagen del producto', imagesArray);
                            } else {
                                console.error('openLightbox no está definida');
                            }
                        }
                    }
                });
                
                // Event listeners para filtros (solo cuando el DOM esté listo)
                const searchInput = document.getElementById('searchInput');
                const filterCategory = document.getElementById('filterCategory');
                const filterPrice = document.getElementById('filterPrice');
                const filterStock = document.getElementById('filterStock');
                
                if (searchInput) {
                    searchInput.addEventListener('input', filterProducts);
                }
                if (filterCategory) {
                    filterCategory.addEventListener('change', filterProducts);
                }
                if (filterPrice) {
                    filterPrice.addEventListener('change', filterProducts);
                }
                if (filterStock) {
                    filterStock.addEventListener('change', filterProducts);
                }
                
                // Cerrar lightbox con tecla ESC
                document.addEventListener('keydown', (e) => {
                    try {
                        if (e.key === 'Escape') closeLightbox();
                        if (e.key === 'ArrowLeft') prevImage();
                        if (e.key === 'ArrowRight') nextImage();
                    } catch(err) {
                        console.error('Error en keydown handler:', err);
                    }
                });
                
                // Asegurar que la primera categoría esté visible
            const firstSection = document.querySelector('.category-section');
            if (firstSection) {
                firstSection.style.display = 'block';
                    firstSection.style.visibility = 'visible';
                    // Mostrar todos los productos de la primera categoría
                    const firstProducts = firstSection.querySelectorAll('.product-card');
                    firstProducts.forEach(product => {
                        product.style.display = 'block';
                        product.style.visibility = 'visible';
                    });
                }
                
                // Marcar el primer botón de categoría como activo
                const firstBtn = document.querySelector('.category-btn');
                if (firstBtn) {
                    firstBtn.style.background = '#667eea';
                    firstBtn.style.color = 'white';
                    firstBtn.classList.add('active');
            }
            
                // Verificar que los productos se muestren
                setTimeout(() => {
                    const visibleProducts = document.querySelectorAll('.product-card[style*="display: block"], .product-card:not([style*="display: none"])');
                    console.log('Productos visibles:', visibleProducts.length);
                    if (visibleProducts.length === 0) {
                        console.warn('⚠️ No hay productos visibles, forzando visualización...');
                        document.querySelectorAll('.category-section').forEach((section, idx) => {
                            if (idx === 0) {
                                section.style.display = 'block';
                                section.querySelectorAll('.product-card').forEach(card => {
                                    card.style.display = 'block';
                                    card.style.visibility = 'visible';
                                });
                            }
                        });
                    }
                }, 200);
            } catch(e) {
                console.error('Error en window.load:', e);
            }
        });

        window.onclick = function(event) {
            const modal = document.getElementById('cartModal');
            if (event.target === modal) {
                modal.style.display = 'none';
            }
        };
    </script>
</body>
</html>`;
}

app.get('/catalog/:storeId', async (req, res) => {
    const startTime = Date.now();
    try {
        const storeId = req.params.storeId;

        // Verificar caché primero
        const cacheKey = `catalog_${storeId}`;
        const cached = catalogCache.get(cacheKey);
        if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
            console.log(`📦 Sirviendo catálogo desde caché para tienda ${storeId}`);
            // Headers de caché para el navegador (30 minutos)
            res.set({
                'Cache-Control': 'public, max-age=1800',
                'Content-Type': 'text/html; charset=utf-8'
            });
            return res.send(cached.html);
        }

        const connection = await getDatabaseConnection();
        
        // Esperar a que la conexión esté lista (con timeout)
        if (connection.readyState !== 1) {
            await Promise.race([
                new Promise((resolve) => {
                    if (connection.readyState === 1) {
                        resolve();
                    } else {
                        connection.once('connected', resolve);
                    }
                }),
                new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout')), 5000))
            ]).catch(() => {
                console.warn('Timeout esperando conexión a BD, continuando...');
            });
        }
        
        const db = connection.db;
        
        if (!db) {
            return res.status(500).send('<h1>❌ Error de conexión a la base de datos</h1>');
        }

        // Buscar tienda con proyección para solo obtener campos necesarios
        const store = await db.collection('stores').findOne(
            { _id: new mongoose.Types.ObjectId(storeId) },
            { projection: { name: 1, address: 1, phone: 1 } }
        );

        if (!store) {
            return res.status(404).send('<h1>❌ Tienda no encontrada</h1>');
        }

        // Buscar productos de la tienda (más flexible)
        let products = [];
        
        try {
            // Construir query base: productos activos (status !== 'inactive' o sin status)
            const baseQuery = {
                $or: [
                    { status: { $exists: false } },
                    { status: null },
                    { status: 'active' },
                    { status: { $ne: 'inactive' } }
                ]
            };
            
            // 1. Intentar buscar con ObjectId de la tienda (con límite para rendimiento)
            const queryWithStore = {
                ...baseQuery,
            store: new mongoose.Types.ObjectId(storeId)
            };
            
            products = await db.collection('jewelries')
                .find(queryWithStore)
                .limit(200) // Límite para mejorar rendimiento
                .toArray();
            console.log(`🔍 Productos activos con store ObjectId para tienda ${storeId}: ${products.length}`);
            
            // 2. Si no hay productos, buscar productos sin tienda asignada que estén activos
            if (products.length === 0) {
                products = await db.collection('jewelries').find({
                    $and: [
                        {
                            $or: [
                                { store: null },
                                { store: { $exists: false } }
                            ]
                        },
                        {
                            $or: [
                                { status: { $exists: false } },
                                { status: null },
                                { status: 'active' },
                                { status: { $ne: 'inactive' } }
                            ]
                        }
                    ]
                }).limit(100).toArray();
                
                console.log(`🔍 Productos sin tienda asignada (activos) encontrados: ${products.length}`);
            }
            
            // 3. Si aún no hay productos, buscar TODOS los productos activos (último recurso)
            if (products.length === 0) {
                products = await db.collection('jewelries').find({
                    $or: [
                        { status: { $exists: false } },
                        { status: null },
                        { status: 'active' },
                        { status: { $ne: 'inactive' } }
                    ]
                }).limit(100).toArray();
                
                console.log(`🔍 Todos los productos activos encontrados: ${products.length}`);
            }
            
            // Filtrar productos inactivos manualmente por si acaso
            products = products.filter(p => {
                const status = p.status;
                return !status || status !== 'inactive';
            });
            
        } catch (queryError) {
            console.error('Error en consulta de productos:', queryError);
            // Intentar consulta más simple - solo productos que no sean inactive
            try {
                products = await db.collection('jewelries').find({
                    $or: [
                        { status: { $exists: false } },
                        { status: null },
                        { status: 'active' },
                        { status: { $ne: 'inactive' } }
                    ]
                }).limit(100).toArray();
                console.log(`🔍 Productos encontrados (consulta simple): ${products.length}`);
            } catch (e) {
                console.error('Error en consulta simple:', e);
                products = [];
            }
        }

        console.log(`✅ Total de productos para mostrar: ${products.length}`);

        const html = generateCatalogHTML(store, products);
        
        // Guardar en caché (cacheKey ya está definido arriba)
        if (catalogCache.size >= MAX_CACHE_SIZE) {
            // Eliminar entrada más antigua
            const oldestKey = Array.from(catalogCache.keys())[0];
            catalogCache.delete(oldestKey);
        }
        catalogCache.set(cacheKey, { html, timestamp: Date.now() });
        
        const loadTime = Date.now() - startTime;
        console.log(`⏱️  Catálogo generado en ${loadTime}ms para tienda ${storeId}`);
        
        // Headers de caché para el navegador (30 minutos - coincide con caché del servidor)
        res.set({
            'Cache-Control': 'public, max-age=1800',
            'Content-Type': 'text/html; charset=utf-8'
        });
        
        res.send(html);
    } catch (error) {
        console.error('Error generando catálogo:', error);
        res.status(500).send(`<h1>❌ Error al generar el catálogo</h1><p>${error.message}</p>`);
    }
});

// Endpoint para invalidar caché de catálogos (útil cuando se actualizan productos)
app.post('/api/cache/invalidate', async (req, res) => {
    try {
        const { storeId } = req.body || {};
        
        if (storeId) {
            // Invalidar caché de una tienda específica
            const cacheKey = `catalog_${storeId}`;
            const deleted = catalogCache.delete(cacheKey);
            console.log(`🗑️  Caché invalidado para tienda ${storeId}: ${deleted ? 'eliminado' : 'no encontrado'}`);
            return res.json({ 
                success: true, 
                message: `Caché invalidado para tienda ${storeId}`,
                deleted 
            });
        } else {
            // Invalidar todo el caché
            const size = catalogCache.size;
            catalogCache.clear();
            console.log(`🗑️  Todo el caché invalidado: ${size} entradas eliminadas`);
            return res.json({ 
                success: true, 
                message: `Todo el caché invalidado`,
                deletedCount: size 
            });
        }
    } catch (error) {
        console.error('Error invalidando caché:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

app.post('/api/orders', async (req, res) => {
    try {
        const { storeId, customerInfo: customerInfoFromBody, items, source } = req.body || {};
        
        // Compatibilidad: si customerInfo viene como objeto, usarlo directamente
        // Si vienen campos separados (legacy), construir customerInfo
        let customerInfo;
        if (customerInfoFromBody && typeof customerInfoFromBody === 'object') {
            // Nuevo formato: customerInfo como objeto
            customerInfo = {
                name: customerInfoFromBody.name || '',
                phone: customerInfoFromBody.phone || '',
                address: customerInfoFromBody.address || '',
                notes: customerInfoFromBody.notes || '',
                addressData: customerInfoFromBody.addressData || undefined
            };
        } else {
            // Formato legacy: campos separados (para compatibilidad)
            const { name, phone, address, addressData, notes } = req.body || {};
            customerInfo = {
                name: name || '',
                phone: phone || '',
                address: address || '',
                notes: notes || '',
                addressData: addressData || undefined
            };
        }
        
        // Validación detallada del storeId con logs
        console.log('🔍 Verificando storeId desde catálogo web:', {
            storeId: storeId,
            storeIdType: typeof storeId,
            storeIdIsNull: storeId === null,
            storeIdIsUndefined: storeId === undefined,
            storeIdIsEmpty: storeId === '',
            bodyStoreId: req.body.storeId
        });
        
        if (!storeId || storeId === null || storeId === undefined || storeId === '') {
            console.error('❌ ERROR: storeId es null/undefined/vacío desde catálogo web', { body: req.body });
            return res.status(400).json({ success: false, message: 'storeId es requerido para crear un pedido' });
        }
        
        if (!customerInfo.name || !customerInfo.phone || !customerInfo.address || !Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ success: false, message: 'Faltan datos del pedido' });
        }

        // Calcular total
        const total = items.reduce((sum, item) => sum + (item.price * item.quantity), 0);
        
        // Normalizar teléfono para userWhatsAppId (necesario para notificaciones)
        let userWhatsAppId = null;
        const phoneDigits = customerInfo.phone.replace(/\D/g, '');
        if (phoneDigits.length >= 10) {
            if (phoneDigits.length === 10) {
                userWhatsAppId = '52' + phoneDigits;
            } else if (phoneDigits.length === 11 && phoneDigits.startsWith('1')) {
                userWhatsAppId = '52' + phoneDigits.substring(1);
            } else if (phoneDigits.length === 13 && phoneDigits.startsWith('521')) {
                userWhatsAppId = '52' + phoneDigits.substring(3);
            } else if (phoneDigits.length >= 12) {
                userWhatsAppId = phoneDigits.substring(phoneDigits.length - 12); // Últimos 12 dígitos
                if (!userWhatsAppId.startsWith('52')) {
                    userWhatsAppId = '52' + userWhatsAppId.substring(userWhatsAppId.length - 10);
                }
            }
        }
        
        // Validación final antes de crear el pedido
        if (!storeId || storeId === null || storeId === undefined || storeId === '') {
            console.error('❌ ERROR CRÍTICO: storeId es null/undefined', { storeId, body: req.body });
            return res.status(400).json({ success: false, message: 'storeId inválido' });
        }
        
        console.log('✅ storeId válido antes de crear pedido en backend:', { storeId, total });
        
        // ✅ USAR LA API REST EN LUGAR DE GUARDAR DIRECTAMENTE EN MONGODB
        // Preparar items en el formato que espera el servicio
        const formattedItems = items.map(it => ({
            id: it.id, // El servicio mapea id/productId a jewelryId
            productId: it.id, // También como productId para compatibilidad
            jewelryId: it.id, // También como jewelryId
            name: it.name,
            quantity: it.quantity,
            price: it.price,
            unitPrice: it.price,
            subtotal: it.price * it.quantity
        }));

        // Crear el pedido usando el servicio que llama a la API REST
        let result;
        try {
            result = await createOrderInBackend(
                storeId,           // storeId (string)
                customerInfo,      // customerInfo (se mapea a customer)
                formattedItems,    // items
                total,             // total
                source || 'web_catalog', // source
                userWhatsAppId      // userId (para notificaciones)
            );
            
            console.log('✅ Pedido creado exitosamente en backend:', {
                orderId: result.orderId,
                orderNumber: result.orderNumber,
                storeId: result.storeId
            });
        } catch (error) {
            console.error('❌ Error al crear pedido en backend:', error.message);
            return res.status(500).json({
                success: false,
                message: `Error al crear pedido: ${error.message}`
            });
        }
        
        // Extraer datos del resultado para compatibilidad con el código existente
        const orderNumber = result.orderNumber || result.data?.orderNumber;
        const insertedId = result._id || result.orderId || result.data?._id;
        
        // CRÍTICO: Verificar que orderNumber esté presente
        if (!orderNumber) {
            console.error('❌ ERROR CRÍTICO: orderNumber NO está presente en la respuesta del backend');
            console.error('  - result completo:', JSON.stringify(result, null, 2));
            console.error('  - result.orderNumber:', result.orderNumber);
            console.error('  - result.data?.orderNumber:', result.data?.orderNumber);
            // Intentar obtenerlo de otra forma
            const fallbackOrderNumber = result.data?.orderNumber || result.orderNumber;
            if (!fallbackOrderNumber) {
                return res.status(500).json({
                    success: false,
                    message: 'Error: El pedido se creó pero no se generó el número de folio. Por favor, contacta al administrador.'
                });
            }
        }
        
        console.log('✅ orderNumber extraído correctamente:', orderNumber);
        
        // ============================================
        // ENVIAR NOTIFICACIÓN AL CLIENTE POR WHATSAPP
        // ============================================
        if (userWhatsAppId) {
            try {
                console.log('📤 Enviando notificación de pedido al cliente...', { userWhatsAppId, orderNumber });
                
                // Construir objeto order para getPaymentText
                const orderForCustomer = {
                    _id: insertedId,
                    orderId: insertedId?.toString ? insertedId.toString() : String(insertedId),
                    orderNumber: orderNumber,
                    total: total,
                    items: items.map(it => ({
                        productId: it.id,
                        productName: it.name,
                        quantity: it.quantity,
                        unitPrice: it.price,
                        subtotal: it.price * it.quantity
                    })),
                    customerInfo: customerInfo,
                    status: 'pending',
                    createdAt: new Date()
                };
                
                // Generar texto de pago directamente (evitar dependencias circulares)
                const path = await import('path');
                const fs = await import('fs');
                const MessageMedia = (await import('whatsapp-web.js')).MessageMedia;
                
                // Construir texto de pago
                // CRÍTICO: Asegurar que orderNumber esté presente
                const displayOrderNumber = orderNumber || insertedId?.toString().slice(-8) || 'PENDIENTE';
                let paymentText = `💳 *INFORMACIÓN PARA PAGO*\n\n`;
                paymentText += `📋 *PEDIDO #${displayOrderNumber}*\n\n`;
                paymentText += `🛍️ *Productos:*\n`;
                
                items.forEach((item, index) => {
                    paymentText += `${index + 1}. *${item.name}*\n`;
                    paymentText += `   ${item.quantity}x $${item.price.toFixed(2)} = $${(item.price * item.quantity).toFixed(2)}\n\n`;
                });
                
                paymentText += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
                paymentText += `💰 *TOTAL A PAGAR: $${total.toFixed(2)}*\n`;
                paymentText += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
                paymentText += `📝 *Concepto:* Pedido #${displayOrderNumber}\n\n`;
                paymentText += `🏦 *Datos bancarios:*\n`;
                paymentText += `• Banco: Banorte\n`;
                paymentText += `• CLABE: 4915663058960082\n`;
                paymentText += `• Nombre: Joyerias Gracia\n\n`;
                paymentText += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
                paymentText += `✅ *Después de pagar:*\n`;
                paymentText += `📸 Toma una foto del comprobante y envíala aquí mismo\n`;
                paymentText += `⏱️ Tu pedido será procesado en cuanto confirmemos el pago\n\n`;
                paymentText += `💬 Escribe "pago" en cualquier momento para ver esta información de nuevo.`;
                
                // Normalizar número de teléfono del cliente
                let customerPhone = String(userWhatsAppId).replace(/\D/g, '');
                if (customerPhone.length === 10) {
                    customerPhone = '52' + customerPhone;
                } else if (customerPhone.length === 11 && customerPhone.startsWith('1')) {
                    customerPhone = '52' + customerPhone.substring(1);
                } else if (customerPhone.length === 13 && customerPhone.startsWith('521')) {
                    customerPhone = '52' + customerPhone.substring(2);
                }
                
                if (!customerPhone || customerPhone.length < 12) {
                    console.warn('⚠️ Número de teléfono del cliente inválido', { userWhatsAppId, customerPhone });
                } else {
                    // Preparar mensajes
                    const now = new Date();
                    const dateStr = now.toLocaleDateString('es-MX', { 
                        year: 'numeric', 
                        month: 'long', 
                        day: 'numeric' 
                    });
                    const timeStr = now.toLocaleTimeString('es-MX', { 
                        hour: '2-digit', 
                        minute: '2-digit' 
                    });
                    
                    let ticket = `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
                    ticket += `        🎫 *RESUMEN DE TU PEDIDO* 🎫\n`;
                    ticket += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
                    // Asegurar que orderNumber esté presente
                    const displayOrderNumber = orderNumber || insertedId?.toString().slice(-8) || 'PENDIENTE';
                    ticket += `📋 *FOLIO:* #${displayOrderNumber}\n`;
                    ticket += `📅 *FECHA:* ${dateStr}\n`;
                    ticket += `🕐 *HORA:* ${timeStr}\n\n`;
                    ticket += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
                    ticket += `👤 *INFORMACIÓN DEL CLIENTE*\n`;
                    ticket += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
                    ticket += `*Nombre:* ${customerInfo.name}\n`;
                    ticket += `*Teléfono:* ${customerInfo.phone}\n`;
                    ticket += `*Dirección:* ${customerInfo.address}\n`;
                    if (customerInfo.notes) {
                        ticket += `*Referencias:* ${customerInfo.notes}\n`;
                    }
                    ticket += `\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
                    ticket += `🛍️ *PRODUCTOS*\n`;
                    ticket += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
                    
                    items.forEach((item, index) => {
                        ticket += `${index + 1}. *${item.name}*\n`;
                        ticket += `   Cantidad: ${item.quantity} x $${item.price.toFixed(2)}\n`;
                        ticket += `   Subtotal: $${(item.price * item.quantity).toFixed(2)}\n`;
                        if (index < items.length - 1) {
                            ticket += `\n`;
                        }
                    });
                    
                    ticket += `\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;
                    ticket += `💰 *TOTAL:* $${total.toFixed(2)}\n`;
                    ticket += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n`;
                    
                    const confirmationMessage = `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
                        `    ✅ *PEDIDO #${orderNumber} REGISTRADO* ✅\n` +
                        `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n\n` +
                        `🎉 ¡Tu pedido ha sido registrado exitosamente!\n\n` +
                        `📋 A continuación recibirás la información para realizar el pago.\n\n` +
                        `💡 *Después de pagar:*\n` +
                        `   Envía una foto de tu comprobante aquí mismo`;
                    
                    // Función helper para enviar mensaje: Twilio → Meta Cloud API → WhatsApp Web
                    const sendMessageToCustomer = async (message) => {
                        let sent = false;
                        
                        // 1. Intentar con Twilio primero (más confiable)
                        if (isTwilioConfigured()) {
                            try {
                                await sendTwilioMessage(customerPhone, message);
                                sent = true;
                                return sent;
                            } catch (twilioError) {
                                console.error('❌ Error con Twilio para cliente, intentando Meta Cloud API:', twilioError.message);
                            }
                        }
                        
                        // 2. Intentar con Meta Cloud API
                        if (!sent && isCloudAPIConfigured()) {
                            try {
                                await sendWhatsAppCloudMessage(customerPhone, message);
                                sent = true;
                                return sent;
                            } catch (cloudError) {
                                if (cloudError.isAccountLocked || cloudError.code === 131031) {
                                    console.warn('⚠️ CUENTA DE META BLOQUEADA - Usando WhatsApp Web como respaldo para cliente');
                                } else {
                                    console.error('❌ Error con Meta Cloud API para cliente, intentando WhatsApp Web:', cloudError.message);
                                }
                            }
                        }
                        
                        // 3. Fallback a WhatsApp Web
                        if (!sent) {
                            const waClient = globalThis.whatsappClient || global.whatsappClient;
            if (waClient && typeof waClient.sendMessage === 'function') {
                                const customerWhatsAppId = `${customerPhone}@c.us`;
                                try {
                                    await waClient.sendMessage(customerWhatsAppId, message);
                                    sent = true;
                                } catch (webError) {
                                    throw new Error(`Todos los métodos fallaron. Último error (WhatsApp Web): ${webError.message}`);
                                }
                            } else {
                                throw new Error('WhatsApp Web no disponible y otros métodos fallaron');
                            }
                        }
                        
                        return sent;
                    };
                    
                    // Enviar todos los mensajes
                    try {
                        await sendMessageToCustomer(ticket);
                        console.log('✅ Resumen del pedido enviado al cliente', { userWhatsAppId: customerPhone, orderNumber });
                        
                        await sendMessageToCustomer(confirmationMessage);
                        console.log('✅ Confirmación enviada al cliente', { userWhatsAppId: customerPhone, orderNumber });
                        
                        await sendMessageToCustomer(paymentText);
                        console.log('✅ Información de pago enviada al cliente', { userWhatsAppId: customerPhone, orderNumber });
                        
                        // Intentar enviar imagen de referencia si existe
                        const PAYMENT_IMAGE_PATH = path.join(process.cwd(), 'assets', 'transferencia.png');
                        if (fs.existsSync(PAYMENT_IMAGE_PATH)) {
                            try {
                                // Para imágenes, solo usar WhatsApp Web (Cloud API requiere configuración adicional)
                                const waClient = globalThis.whatsappClient || global.whatsappClient;
                                if (waClient && typeof waClient.sendMessage === 'function') {
                                    const customerWhatsAppId = `${customerPhone}@c.us`;
                                    const media = MessageMedia.fromFilePath(PAYMENT_IMAGE_PATH);
                                    await waClient.sendMessage(customerWhatsAppId, media, { caption: '📸 Referencia de transferencia bancaria' });
                                    console.log('✅ Imagen de pago enviada al cliente', { userWhatsAppId: customerPhone });
                                }
                            } catch (imgError) {
                                console.warn('No se pudo enviar imagen de pago al cliente', { userWhatsAppId: customerPhone, error: imgError.message });
                            }
                        }
                    } catch (sendError) {
                        throw sendError;
                    }
                }
            } catch (customerNotifyError) {
                console.error('❌ Error enviando notificación al cliente', { 
                    userWhatsAppId, 
                    orderNumber, 
                    error: customerNotifyError.message,
                    stack: customerNotifyError.stack 
                });
                // No fallar el pedido si no se puede notificar al cliente
            }
        } else {
            console.warn('⚠️ No se pudo calcular userWhatsAppId, no se enviará notificación al cliente', { 
                customerPhone: customerInfo.phone 
            });
        }
        
        // Enviar notificación a la TIENDA por WhatsApp
        console.log('📤 Intentando enviar notificación de pedido a tienda...', { storeId, orderNumber });
        
        try {
            // Obtener conexión a la base de datos para buscar información de la tienda
            await getDatabaseConnection();
            const db = mongoose.connection.db;
            
            // Obtener información de la tienda
            const store = await db.collection('stores').findOne({
                _id: new mongoose.Types.ObjectId(storeId)
            });
                
            if (!store || !store.phone) {
                console.warn('⚠️ No se puede enviar notificación: tienda sin teléfono o no encontrada', { storeId });
            } else {
                // Normalizar teléfono
                    let storePhone = String(store.phone).replace(/\D/g, '');
                    if (storePhone.length === 10) {
                        storePhone = '52' + storePhone;
                    } else if (storePhone.length === 11 && storePhone.startsWith('1')) {
                        storePhone = '52' + storePhone.substring(1);
                    } else if (storePhone.length === 13 && storePhone.startsWith('521')) {
                        storePhone = '52' + storePhone.substring(3);
                    }
                    
                if (storePhone && storePhone.length >= 12) {
                        // Formatear fecha y hora
                        const now = new Date();
                        
                // Preparar items para el ticket
                        const ticketItems = items.map(item => ({
                            name: item.name || 'Producto',
                            quantity: item.quantity || 1,
                            price: item.price || 0
                        }));
                        
                // Crear mensaje para la tienda
                        const storeMessage = formatStoreTicket({
                            orderNumber: orderNumber,
                            storeName: store.name || 'Sin nombre',
                            date: now,
                            customerInfo: {
                                name: customerInfo.name,
                                phone: customerInfo.phone,
                                address: customerInfo.address,
                                notes: customerInfo.notes,
                                addressData: customerInfo.addressData
                            },
                            items: ticketItems,
                            total: total,
                            origin: 'web'
                        });
                        
                // Intentar enviar: Twilio → Meta Cloud API → WhatsApp Web
                let sent = false;
                
                // 1. Intentar con Twilio primero (más confiable)
                if (isTwilioConfigured()) {
                    try {
                        console.log('📱 Intentando enviar con Twilio...');
                        const result = await sendTwilioMessage(storePhone, storeMessage);
                        console.log('✅ Notificación enviada a la tienda usando Twilio', {
                            storeId,
                            storeName: store.name,
                            storePhone,
                            orderNumber,
                            messageId: result.messageId
                        });
                        sent = true;
                    } catch (twilioError) {
                        console.error('❌ Error con Twilio, intentando Meta Cloud API:', twilioError.message);
                    }
                }
                
                // 2. Intentar con Meta Cloud API
                if (!sent && isCloudAPIConfigured()) {
                    try {
                        console.log('🌐 Intentando enviar con Meta WhatsApp Cloud API...');
                        const result = await sendWhatsAppCloudMessage(storePhone, storeMessage);
                        console.log('✅ Notificación enviada a la tienda usando Meta Cloud API', {
                            storeId,
                            storeName: store.name,
                            storePhone,
                            orderNumber,
                            messageId: result.messageId
                        });
                        sent = true;
                    } catch (cloudError) {
                        if (cloudError.isAccountLocked || cloudError.code === 131031) {
                            console.warn('⚠️ CUENTA DE META BLOQUEADA - Usando WhatsApp Web como respaldo:', cloudError.message);
                } else {
                            console.error('❌ Error con Meta Cloud API, intentando WhatsApp Web como respaldo:', cloudError.message);
                        }
                    }
                }
                
                // 3. Fallback a WhatsApp Web si otros métodos fallaron
                if (!sent) {
                    try {
                        const waClient = globalThis.whatsappClient || global.whatsappClient;
                        
                        if (waClient && typeof waClient.sendMessage === 'function') {
                            console.log('📱 Intentando enviar con WhatsApp Web (fallback)...');
                            const storeWhatsAppId = `${storePhone}@c.us`;
                        await waClient.sendMessage(storeWhatsAppId, storeMessage);
                            console.log('✅ Notificación enviada a la tienda usando WhatsApp Web (fallback)', {
                            storeId,
                            storeName: store.name,
                            storePhone,
                            orderNumber
                        });
            } else {
                            console.warn('⚠️ WhatsApp Web no disponible como respaldo');
                        }
                    } catch (webError) {
                        console.error('❌ Error enviando notificación (tanto Cloud API como WhatsApp Web fallaron):', {
                            storeId,
                            storeName: store.name,
                            storePhone,
                            orderNumber,
                            error: webError.message
                        });
                    }
                }
                }
            }
        } catch (notifyError) {
            console.error('❌ Error general procesando notificación a la tienda (web):', notifyError);
        }

        return res.json({ success: true, orderId: insertedId, orderNumber });
    } catch (error) {
        console.error('Error creando pedido desde web:', error);
        return res.status(500).json({ success: false, message: 'Error al crear el pedido' });
    }
});

// Endpoint de prueba para enviar notificación a una tienda
app.post('/api/test/store-notification', async (req, res) => {
    try {
        const { storeName } = req.body || {};
        if (!storeName) {
            return res.status(400).json({ success: false, message: 'Falta el nombre de la tienda' });
        }

        await getDatabaseConnection();
        const db = mongoose.connection.db;

        // Buscar la tienda por nombre
        const store = await db.collection('stores').findOne({
            name: { $regex: new RegExp(storeName, 'i') }
        });

        if (!store) {
            return res.status(404).json({ success: false, message: `No se encontró la tienda: ${storeName}` });
        }

        if (!store.phone) {
            return res.status(400).json({ success: false, message: 'La tienda no tiene número de teléfono' });
        }

        // Verificar que el cliente de WhatsApp esté disponible
        const waClient = globalThis.whatsappClient;
        
        if (!waClient || typeof waClient.sendMessage !== 'function') {
            return res.status(503).json({ success: false, message: 'Cliente de WhatsApp no está disponible' });
        }

        // Normalizar teléfono
        let storePhone = String(store.phone).replace(/\D/g, '');
        
        if (storePhone.length === 10) {
            storePhone = '52' + storePhone;
        } else if (storePhone.length === 11 && storePhone.startsWith('1')) {
            storePhone = '52' + storePhone.substring(1);
        } else if (storePhone.length === 13 && storePhone.startsWith('521')) {
            storePhone = '52' + storePhone.substring(3);
        }

        const storeWhatsAppId = `${storePhone}@c.us`;

        // Verificar si existe chat
        let chatExists = false;
        try {
            await waClient.getChatById(storeWhatsAppId);
            chatExists = true;
        } catch (chatError) {
            // Chat no existe
        }

        // Mensaje de prueba
        const testMessage = `🧪 *PRUEBA DE NOTIFICACIÓN*\n\n` +
            `Esta es una notificación de prueba para verificar que el sistema funciona correctamente.\n\n` +
            `📋 Tienda: ${store.name}\n` +
            `📱 Teléfono: ${store.phone}\n` +
            `🆔 WhatsApp ID: ${storeWhatsAppId}\n` +
            `💬 Chat existía: ${chatExists ? 'Sí ✅' : 'No ⚠️'}\n\n` +
            `Si recibes este mensaje, significa que las notificaciones funcionan correctamente. ✅`;

        try {
            await waClient.sendMessage(storeWhatsAppId, testMessage);
            
            return res.json({
                success: true,
                message: 'Mensaje de prueba enviado exitosamente',
                data: {
                    storeName: store.name,
                    storePhone,
                    storeWhatsAppId,
                    chatExisted: chatExists
                }
            });
        } catch (sendError) {
            const errorMsg = sendError.message || sendError.toString();
            const isLidError = errorMsg.includes('No LID for user') || errorMsg.includes('LID');
            const isUserNotFound = errorMsg.includes('not found') || errorMsg.includes('No user found');

            return res.status(500).json({
                success: false,
                message: 'Error al enviar mensaje',
                error: errorMsg.substring(0, 200),
                isLidError: isLidError || isUserNotFound,
                data: {
                    storeName: store.name,
                    storePhone,
                    storeWhatsAppId,
                    chatExisted: chatExists,
                    solution: isLidError || isUserNotFound 
                        ? 'Agrega el número a contactos del teléfono o que la tienda envíe un mensaje al bot primero'
                        : 'Error desconocido'
                }
            });
        }
    } catch (error) {
        console.error('Error en prueba de notificación:', error);
        return res.status(500).json({ success: false, message: 'Error en la prueba', error: error.message });
    }
});

// Historial de pedidos por teléfono (para el catálogo web)
app.post('/api/orders/history', async (req, res) => {
    try {
        const { phone, storeId } = req.body || {};
        if (!phone) {
            return res.status(400).json({ success: false, message: 'Falta el número de teléfono' });
        }
        
        await getDatabaseConnection();
        const db = mongoose.connection.db;
        
        const digits = String(phone).replace(/[^0-9]/g, '');
        if (!digits || digits.length < 10) {
            return res.status(400).json({ success: false, message: 'Número de teléfono inválido' });
        }
        const last10 = digits.slice(-10);
        
        // Buscar coincidencias por los últimos 10 dígitos dentro de customerInfo.phone
        const phoneRegex = new RegExp(last10 + '$');
        const query = {
            'customerInfo.phone': { $regex: phoneRegex }
        };
        if (storeId) {
            try {
                query.storeId = new mongoose.Types.ObjectId(storeId);
            } catch {
                // ignorar storeId inválido
            }
        }
        
        const orders = await db.collection('orders')
            .find(query)
            .sort({ createdAt: -1 })
            .limit(20)
            .project({
                _id: 1,
                orderNumber: 1,
                total: 1,
                status: 1,
                createdAt: 1
            })
            .toArray();
        
        return res.json({ success: true, orders });
    } catch (error) {
        console.error('Error consultando historial de pedidos:', error);
        return res.status(500).json({ success: false, message: 'Error al consultar historial' });
    }
});

// Dashboard para tiendas - Ver pedidos en tiempo real
app.get('/tienda/:storeId', async (req, res) => {
    try {
        const storeId = req.params.storeId;
        
        await getDatabaseConnection();
        const db = mongoose.connection.db;
        
        const store = await db.collection('stores').findOne({
            _id: new mongoose.Types.ObjectId(storeId)
        });
        
        if (!store) {
            return res.status(404).send('<h1>❌ Tienda no encontrada</h1>');
        }
        
        // Obtener pedidos de la tienda
        const orders = await db.collection('orders').find({
            storeId: new mongoose.Types.ObjectId(storeId)
        }).sort({ createdAt: -1 }).limit(100).toArray();
        
        // Agrupar por estado
        const pending = orders.filter(o => o.status === 'pending');
        const processing = orders.filter(o => o.status === 'processing');
        const delivered = orders.filter(o => o.status === 'delivered');
        const cancelled = orders.filter(o => o.status === 'cancelled');
        
        const html = `
<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Dashboard - ${store.name}</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            padding: 20px;
            min-height: 100vh;
        }
        .container {
            max-width: 1200px;
            margin: 0 auto;
            background: white;
            border-radius: 20px;
            padding: 30px;
            box-shadow: 0 20px 60px rgba(0,0,0,0.3);
        }
        h1 {
            color: #333;
            margin-bottom: 10px;
            font-size: 2em;
        }
        .store-info {
            color: #666;
            margin-bottom: 30px;
            padding-bottom: 20px;
            border-bottom: 2px solid #eee;
        }
        .stats {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 15px;
            margin-bottom: 30px;
        }
        .stat-card {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            padding: 20px;
            border-radius: 15px;
            text-align: center;
        }
        .stat-card.pending { background: linear-gradient(135deg, #f093fb 0%, #f5576c 100%); }
        .stat-card.processing { background: linear-gradient(135deg, #4facfe 0%, #00f2fe 100%); }
        .stat-card.delivered { background: linear-gradient(135deg, #43e97b 0%, #38f9d7 100%); }
        .stat-card.cancelled { background: linear-gradient(135deg, #fa709a 0%, #fee140 100%); }
        .stat-number {
            font-size: 2.5em;
            font-weight: bold;
            margin: 10px 0;
        }
        .stat-label {
            font-size: 0.9em;
            opacity: 0.9;
        }
        .orders-section {
            margin-top: 30px;
        }
        .section-title {
            font-size: 1.5em;
            margin: 20px 0 15px 0;
            color: #333;
        }
        .order-card {
            background: #f8f9fa;
            border-radius: 12px;
            padding: 20px;
            margin-bottom: 15px;
            border-left: 4px solid #667eea;
            transition: transform 0.2s, box-shadow 0.2s;
        }
        .order-card:hover {
            transform: translateY(-2px);
            box-shadow: 0 5px 15px rgba(0,0,0,0.1);
        }
        .order-card.pending { border-left-color: #f5576c; }
        .order-card.processing { border-left-color: #4facfe; }
        .order-card.delivered { border-left-color: #43e97b; }
        .order-card.cancelled { border-left-color: #fee140; }
        .order-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 15px;
            flex-wrap: wrap;
            gap: 10px;
        }
        .order-number {
            font-size: 1.3em;
            font-weight: bold;
            color: #667eea;
        }
        .order-status {
            padding: 5px 15px;
            border-radius: 20px;
            font-size: 0.85em;
            font-weight: bold;
            text-transform: uppercase;
        }
        .order-status.pending { background: #f5576c; color: white; }
        .order-status.processing { background: #4facfe; color: white; }
        .order-status.delivered { background: #43e97b; color: white; }
        .order-status.cancelled { background: #fee140; color: #333; }
        .order-info {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
            gap: 15px;
            margin-bottom: 15px;
        }
        .info-item {
            font-size: 0.9em;
        }
        .info-label {
            color: #666;
            font-weight: 600;
            margin-bottom: 3px;
        }
        .info-value {
            color: #333;
        }
        .order-items {
            margin-top: 15px;
            padding-top: 15px;
            border-top: 1px solid #ddd;
        }
        .order-item {
            display: flex;
            justify-content: space-between;
            padding: 8px 0;
            border-bottom: 1px solid #eee;
        }
        .order-item:last-child {
            border-bottom: none;
        }
        .order-total {
            margin-top: 15px;
            padding-top: 15px;
            border-top: 2px solid #667eea;
            text-align: right;
            font-size: 1.2em;
            font-weight: bold;
            color: #667eea;
        }
        .order-actions {
            margin-top: 15px;
            display: flex;
            gap: 10px;
            flex-wrap: wrap;
        }
        .btn {
            padding: 10px 20px;
            border: none;
            border-radius: 8px;
            cursor: pointer;
            font-weight: bold;
            transition: all 0.2s;
            font-size: 0.9em;
        }
        .btn:hover {
            transform: translateY(-2px);
            box-shadow: 0 3px 10px rgba(0,0,0,0.2);
        }
        .btn-processing {
            background: #4facfe;
            color: white;
        }
        .btn-delivered {
            background: #43e97b;
            color: white;
        }
        .btn-cancel {
            background: #f5576c;
            color: white;
        }
        .btn-confirm-payment {
            background: #667eea;
            color: white;
        }
        .payment-receipt {
            margin-top: 10px;
            padding: 10px;
            background: #fff3cd;
            border-radius: 8px;
            border-left: 3px solid #ffc107;
        }
        .payment-receipt img {
            max-width: 200px;
            border-radius: 8px;
            margin-top: 10px;
            cursor: pointer;
        }
        .refresh-btn {
            position: fixed;
            bottom: 30px;
            right: 30px;
            background: #667eea;
            color: white;
            border: none;
            border-radius: 50%;
            width: 60px;
            height: 60px;
            font-size: 1.5em;
            cursor: pointer;
            box-shadow: 0 5px 15px rgba(0,0,0,0.3);
            transition: all 0.2s;
        }
        .refresh-btn:hover {
            transform: rotate(180deg) scale(1.1);
        }
        .empty-state {
            text-align: center;
            padding: 40px;
            color: #999;
        }
        @media (max-width: 768px) {
            .container { padding: 15px; }
            .stats { grid-template-columns: 1fr; }
            .order-header { flex-direction: column; align-items: flex-start; }
        }
    </style>
</head>
<body>
    <div class="container">
        <h1>🏪 ${store.name}</h1>
        <div class="store-info">
            📍 ${store.address || 'Sin dirección'} | 📞 ${store.phone || 'Sin teléfono'}
        </div>
        
        <div class="stats">
            <div class="stat-card pending">
                <div class="stat-label">Pendientes</div>
                <div class="stat-number">${pending.length}</div>
            </div>
            <div class="stat-card processing">
                <div class="stat-label">En Proceso</div>
                <div class="stat-number">${processing.length}</div>
            </div>
            <div class="stat-card delivered">
                <div class="stat-label">Entregados</div>
                <div class="stat-number">${delivered.length}</div>
            </div>
            <div class="stat-card cancelled">
                <div class="stat-label">Cancelados</div>
                <div class="stat-number">${cancelled.length}</div>
            </div>
        </div>
        
        ${pending.length > 0 ? `
        <div class="orders-section">
            <h2 class="section-title">⏳ Pedidos Pendientes (${pending.length})</h2>
            ${pending.map(order => formatOrderCard(order)).join('')}
        </div>
        ` : ''}
        
        ${processing.length > 0 ? `
        <div class="orders-section">
            <h2 class="section-title">🔄 En Proceso (${processing.length})</h2>
            ${processing.map(order => formatOrderCard(order)).join('')}
        </div>
        ` : ''}
        
        ${delivered.length > 0 ? `
        <div class="orders-section">
            <h2 class="section-title">✅ Entregados (${delivered.length})</h2>
            ${delivered.map(order => formatOrderCard(order)).join('')}
        </div>
        ` : ''}
        
        ${cancelled.length > 0 ? `
        <div class="orders-section">
            <h2 class="section-title">❌ Cancelados (${cancelled.length})</h2>
            ${cancelled.map(order => formatOrderCard(order)).join('')}
        </div>
        ` : ''}
        
        ${orders.length === 0 ? `
        <div class="empty-state">
            <h2>📦 No hay pedidos aún</h2>
            <p>Los pedidos aparecerán aquí cuando los clientes realicen compras</p>
        </div>
        ` : ''}
    </div>
    
    <button class="refresh-btn" onclick="location.reload()" title="Actualizar">🔄</button>
    
    <script>
        async function updateOrderStatus(orderId, newStatus) {
            if (!confirm('¿Estás seguro de cambiar el estado del pedido?')) return;
            
            try {
                const res = await fetch('/api/orders/update-status', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ orderId, status: newStatus })
                });
                
                const data = await res.json();
                if (data.success) {
                    alert('✅ Estado actualizado correctamente');
                    location.reload();
                } else {
                    alert('❌ Error: ' + (data.message || 'No se pudo actualizar'));
                }
            } catch (error) {
                alert('❌ Error: ' + error.message);
            }
        }
        
        async function confirmPayment(orderId) {
            if (!confirm('¿Confirmar que recibiste el pago de este pedido?')) return;
            
            try {
                const res = await fetch('/api/orders/confirm-payment', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ orderId })
                });
                
                const data = await res.json();
                if (data.success) {
                    alert('✅ Pago confirmado. El cliente será notificado.');
                    location.reload();
                } else {
                    alert('❌ Error: ' + (data.message || 'No se pudo confirmar'));
                }
            } catch (error) {
                alert('❌ Error: ' + error.message);
            }
        }
        
        // Auto-refresh cada 30 segundos
        setInterval(() => {
            if (document.visibilityState === 'visible') {
                location.reload();
            }
        }, 30000);
    </script>
</body>
</html>`;
        
        res.send(html);
    } catch (error) {
        console.error('Error en dashboard:', error);
        res.status(500).send('<h1>❌ Error al cargar el dashboard</h1>');
    }
});

// Función helper para formatear tarjeta de pedido
function formatOrderCard(order) {
    const customer = order.customerInfo || {};
    const date = new Date(order.createdAt);
    const dateStr = date.toLocaleDateString('es-MX', { 
        year: 'numeric', 
        month: 'short', 
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
    
    const statusClass = order.status || 'pending';
    const statusLabels = {
        pending: 'Pendiente',
        processing: 'En Proceso',
        delivered: 'Entregado',
        cancelled: 'Cancelado'
    };
    
    let itemsHtml = '';
    if (order.items && order.items.length > 0) {
        itemsHtml = '<div class="order-items"><strong>Productos:</strong>';
        order.items.forEach(item => {
            itemsHtml += `
                <div class="order-item">
                    <span>${item.productName || item.name} x${item.quantity}</span>
                    <span>$${(item.unitPrice || item.price || 0).toFixed(2)}</span>
                </div>`;
        });
        itemsHtml += '</div>';
    }
    
    let paymentReceiptHtml = '';
    if (order.paymentReceipt && order.paymentReceipt.imageUrl) {
        paymentReceiptHtml = `
            <div class="payment-receipt">
                <strong>💳 Comprobante de pago:</strong>
                <img src="${order.paymentReceipt.imageUrl}" 
                     onclick="window.open('${order.paymentReceipt.imageUrl}', '_blank')" 
                     alt="Comprobante de pago">
                <p style="margin-top: 5px; font-size: 0.85em; color: #666;">
                    ${order.paymentReceipt.uploadedAt ? 
                        'Subido: ' + new Date(order.paymentReceipt.uploadedAt).toLocaleString('es-MX') : ''}
                </p>
            </div>`;
    }
    
    let actionsHtml = '';
    if (order.status === 'pending') {
        actionsHtml = `
            <div class="order-actions">
                ${order.paymentReceipt ? `
                    <button class="btn btn-confirm-payment" 
                            onclick="confirmPayment('${order._id}')">
                        ✅ Confirmar Pago
                    </button>
                ` : '<span style="color: #999; font-size: 0.9em;">⏳ Esperando comprobante de pago</span>'}
                <button class="btn btn-processing" 
                        onclick="updateOrderStatus('${order._id}', 'processing')">
                    🔄 Marcar como En Proceso
                </button>
                <button class="btn btn-cancel" 
                        onclick="updateOrderStatus('${order._id}', 'cancelled')">
                    ❌ Cancelar
                </button>
            </div>`;
    } else if (order.status === 'processing') {
        actionsHtml = `
            <div class="order-actions">
                <button class="btn btn-delivered" 
                        onclick="updateOrderStatus('${order._id}', 'delivered')">
                    ✅ Marcar como Entregado
                </button>
                <button class="btn btn-cancel" 
                        onclick="updateOrderStatus('${order._id}', 'cancelled')">
                    ❌ Cancelar
                </button>
            </div>`;
    }
    
    return `
        <div class="order-card ${statusClass}">
            <div class="order-header">
                <div class="order-number">#${order.orderNumber || order._id.toString().slice(-6)}</div>
                <div class="order-status ${statusClass}">${statusLabels[statusClass] || statusClass}</div>
            </div>
            <div class="order-info">
                <div class="info-item">
                    <div class="info-label">👤 Cliente</div>
                    <div class="info-value">${customer.name || 'Sin nombre'}</div>
                </div>
                <div class="info-item">
                    <div class="info-label">📞 Teléfono</div>
                    <div class="info-value">${customer.phone || 'Sin teléfono'}</div>
                </div>
                <div class="info-item">
                    <div class="info-label">📍 Dirección</div>
                    <div class="info-value">${customer.address || customer.addressData?.fullAddress || 'Sin dirección'}</div>
                </div>
                <div class="info-item">
                    <div class="info-label">📅 Fecha</div>
                    <div class="info-value">${dateStr}</div>
                </div>
            </div>
            ${itemsHtml}
            <div class="order-total">
                Total: $${(order.total || 0).toFixed(2)}
            </div>
            ${paymentReceiptHtml}
            ${actionsHtml}
        </div>`;
}

// Endpoint para actualizar estado de pedido
app.post('/api/orders/update-status', async (req, res) => {
    try {
        const { orderId, status } = req.body;
        
        if (!orderId || !status) {
            return res.status(400).json({ success: false, message: 'Faltan datos' });
        }
        
        await getDatabaseConnection();
        const db = mongoose.connection.db;
        
        // Importar dinámicamente para evitar dependencias circulares
        const { updateOrderStatus } = await import('../orders/orderService.js');
        
        const result = await updateOrderStatus(orderId, status, { notifyCustomer: true });
        
        if (result) {
            res.json({ success: true, message: 'Estado actualizado correctamente' });
        } else {
            res.status(500).json({ success: false, message: 'Error al actualizar el estado del pedido' });
        }
    } catch (error) {
        console.error('Error actualizando estado:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

// Endpoint para confirmar pago
app.post('/api/orders/confirm-payment', async (req, res) => {
    try {
        const { orderId } = req.body;
        
        if (!orderId) {
            return res.status(400).json({ success: false, message: 'Falta orderId' });
        }
        
        await getDatabaseConnection();
        
        // Importar dinámicamente
        const { confirmPayment } = await import('../orders/orderService.js');
        
        const result = await confirmPayment(orderId);
        
        if (result) {
            res.json({ success: true, message: 'Pago confirmado correctamente' });
        } else {
            res.status(500).json({ success: false, message: 'Error al confirmar el pago' });
        }
    } catch (error) {
        console.error('Error confirmando pago:', error);
        res.status(500).json({ success: false, message: error.message });
    }
});

export function startCatalogServer() {
    // Obtener IP local para acceso desde otros dispositivos
    function getLocalIP() {
        const interfaces = networkInterfaces();
        for (const name of Object.keys(interfaces)) {
            for (const iface of interfaces[name]) {
                if (iface.family === 'IPv4' && !iface.internal) {
                    return iface.address;
                }
            }
        }
        return 'localhost';
    }
    
    const LOCAL_IP = getLocalIP();
    
    // Escuchar en todas las interfaces (0.0.0.0) para permitir acceso desde otros dispositivos
    app.listen(PORT, '0.0.0.0', () => {
        console.log(`🌐 Servidor de catálogos ejecutándose en puerto ${PORT}`);
        console.log(`📱 URLs de catálogos:`);
        console.log(`   Local: http://localhost:${PORT}/catalog/:storeId`);
        console.log(`   Red local: http://${LOCAL_IP}:${PORT}/catalog/:storeId`);
        console.log(`\n💡 Para acceder desde otros dispositivos en la misma red, usa:`);
        console.log(`   http://${LOCAL_IP}:${PORT}/catalog/:storeId\n`);
        console.log(`\n🏪 Dashboard para tiendas:`);
        console.log(`   http://localhost:${PORT}/tienda/:storeId`);
        console.log(`   http://${LOCAL_IP}:${PORT}/tienda/:storeId\n`);
    });
}

export default app;
