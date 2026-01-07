// Utilidades para manejar imágenes de productos
import pkg from 'whatsapp-web.js';
const { MessageMedia } = pkg;
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Descarga una imagen desde una URL y la convierte a MessageMedia
 */
async function downloadImage(url) {
    try {
        const response = await axios.get(url, {
            responseType: 'arraybuffer',
            timeout: 10000
        });
        
        const base64 = Buffer.from(response.data).toString('base64');
        const mimeType = response.headers['content-type'] || 'image/jpeg';
        
        return {
            data: base64,
            mimeType: mimeType
        };
    } catch (error) {
        console.error('Error descargando imagen:', error.message);
        return null;
    }
}

/**
 * Obtiene la imagen de un producto y la convierte a MessageMedia
 */
export async function getProductImage(product, client) {
    try {
        // Si el producto tiene imágenes
        if (product.images && product.images.length > 0) {
            const imageUrl = product.images[0];
            
            // Si es una URL
            if (imageUrl.startsWith('http://') || imageUrl.startsWith('https://')) {
                const imageData = await downloadImage(imageUrl);
                if (imageData) {
                    return MessageMedia.fromBuffer(
                        Buffer.from(imageData.data, 'base64'),
                        imageData.mimeType
                    );
                }
            }
            
            // Si es base64
            if (imageUrl.startsWith('data:image')) {
                const base64Data = imageUrl.split(',')[1];
                const mimeMatch = imageUrl.match(/data:([^;]+);/);
                const mimeType = mimeMatch ? mimeMatch[1] : 'image/jpeg';
                
                return MessageMedia.fromBuffer(
                    Buffer.from(base64Data, 'base64'),
                    mimeType
                );
            }
            
            // Si es una ruta de archivo local
            if (fs.existsSync(imageUrl)) {
                return MessageMedia.fromFilePath(imageUrl);
            }
            
            // Intentar con ruta relativa
            const possiblePaths = [
                path.join(process.cwd(), 'uploads', imageUrl),
                path.join(process.cwd(), 'assets', imageUrl),
                path.join(__dirname, '../../uploads', imageUrl),
                path.join(__dirname, '../../assets', imageUrl)
            ];
            
            for (const filePath of possiblePaths) {
                if (fs.existsSync(filePath)) {
                    return MessageMedia.fromFilePath(filePath);
                }
            }
        }
        
        // Si no hay imagen, retornar null
        return null;
    } catch (error) {
        console.error('Error obteniendo imagen del producto:', error);
        return null;
    }
}

/**
 * Envía la imagen de un producto por WhatsApp
 */
export async function sendProductImage(message, client, product) {
    try {
        const media = await getProductImage(product);
        
        if (media) {
            const caption = `📸 *${product.name || 'Producto'}*\n\n` +
                          (product.description ? `${product.description}\n\n` : '') +
                          `💰 Precio: $${product.individualPrice || product.price || 0}`;
            
            await client.sendMessage(message.from, media, { caption });
            return true;
        }
        
        return false;
    } catch (error) {
        console.error('Error enviando imagen:', error);
        return false;
    }
}
















