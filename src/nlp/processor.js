import natural from 'natural';

const { WordNet, TfIdf } = natural;

// Palabras clave para identificar intenciones
const INTENT_KEYWORDS = {
    store_selection: ['tienda', 'tiendas', 'local', 'locales', 'ver tiendas', 'mostrar tiendas', 'cambiar tienda', 'otra tienda'],
    add_to_cart: ['agregar', 'quiero', 'pedido', 'comprar', 'añadir', 'agrega', 'dame', 'necesito el', 'quiero el', 'sí', 'si'],
    view_cart: ['carrito', 'ver carrito', 'mi carrito', 'pedido actual', 'dos'],
    finalize_order: ['finalizar', 'completar pedido', 'terminar pedido', 'confirmar pedido', 'hacer pedido', 'confirmar', 'uno'],
    clear_cart: ['vaciar carrito', 'limpiar carrito', 'borrar carrito', 'tres'],
    remove_from_cart: ['eliminar', 'quitar', 'remover', 'sacar'],
    price: ['precio', 'cuesta', 'costo', 'valor', 'cuanto', 'precios'],
    image: ['imagen', 'foto', 'fotografia', 'muestra', 'ver', 'mostrar', 'fotos', 'imagenes'],
    measure: ['medida', 'medidas', 'tamaño', 'tamanos', 'dimension', 'dimensiones', 'largo', 'ancho', 'alto'],
    availability: ['disponible', 'disponibilidad', 'stock', 'hay', 'tienen', 'existe'],
    catalog: ['catalogo', 'productos', 'joyas', 'anillos', 'collares', 'pulseras', 'pendientes', 'aretes', '4', 'cuatro'],
    material: ['oro', 'plata', 'diamante', 'perla', 'material'],
    search: ['buscar', 'busco', 'necesito', 'tienes'],
    greeting: ['hola', 'hi', 'buenos dias', 'buenas tardes', 'buenas noches', 'saludos'],
    back: ['atrás', 'atras', 'volver', 'anterior', 'aback', 'no'],
    continue_shopping: ['seguir comprando', 'continuar', 'continua', 'mas', 'more'],
    view_all: ['ver todo', 'todo', 'all'],
    order_history: ['mis pedidos', 'pedidos', 'historial', 'mis compras', 'compras anteriores', 'historial de pedidos', 'ver mis pedidos', 'mis ordenes', 'mis órdenes', 'compras', 'qué pedí', 'que pedi', 'mis compras anteriores', 'pedidos anteriores', 'ver pedidos', 'listado de pedidos'],
    order_details: ['pedido', 'ver pedido', 'detalle pedido']
};

// Categorías de productos (mapeadas a las categorías de tu BD)
const CATEGORIES = {
    anillos: ['anillo', 'anillos', 'sortija', 'ring'],
    collares: ['collar', 'collares', 'necklace'],
    pulseras: ['pulsera', 'pulseras', 'brazalete', 'brazaletes'],
    pendientes: ['pendiente', 'pendientes', 'arete', 'aretes', 'aros', 'earrings'],
    cadenas: ['cadena', 'cadenas'],
    esclavas: ['esclava', 'esclavas'],
    pulsos: ['pulso', 'pulsos'],
    charms: ['charm', 'charms', 'dije', 'dijes']
};

export function processMessage(message) {
    const intent = {
        type: 'search', // default
        category: null,
        productName: null,
        query: message,
        isStoreSelection: false,
        productNumber: null,
        quantity: 1
    };
    
    // Detectar si es selección de tienda (prioridad alta)
    if (INTENT_KEYWORDS.store_selection.some(keyword => message.includes(keyword))) {
        intent.type = 'store_selection';
        intent.isStoreSelection = true;
        return intent;
    }
    
    // Detectar si es saludo
    if (INTENT_KEYWORDS.greeting.some(keyword => message.includes(keyword))) {
        intent.type = 'greeting';
        return intent;
    }
    
    // Detectar volver atrás
    if (INTENT_KEYWORDS.back.some(keyword => message.includes(keyword))) {
        intent.type = 'back';
        return intent;
    }
    
    // Detectar seguir comprando
    if (INTENT_KEYWORDS.continue_shopping.some(keyword => message.includes(keyword))) {
        intent.type = 'continue_shopping';
        return intent;
    }
    
    // Detectar ver todo
    if (INTENT_KEYWORDS.view_all.some(keyword => message.includes(keyword))) {
        intent.type = 'view_all';
        return intent;
    }
    
    // Detectar historial de pedidos
    if (INTENT_KEYWORDS.order_history.some(keyword => message.includes(keyword))) {
        intent.type = 'order_history';
        return intent;
    }
    
    // Detectar detalles de pedido
    if (INTENT_KEYWORDS.order_details.some(keyword => message.includes(keyword))) {
        const numbers = message.match(/\d+/g);
        if (numbers && numbers.length > 0) {
            intent.type = 'order_details';
            intent.orderNumber = parseInt(numbers[0]);
        }
        return intent;
    }
    
    // Detectar agregar al carrito (buscar números en el mensaje)
    if (INTENT_KEYWORDS.add_to_cart.some(keyword => message.includes(keyword))) {
        const numbers = message.match(/\d+/g);
        if (numbers && numbers.length > 0) {
            intent.type = 'add_to_cart';
            intent.productNumber = parseInt(numbers[0]);
            if (numbers.length > 1) {
                intent.quantity = parseInt(numbers[1]);
            }
            return intent;
        }
    }
    
    // Detectar ver carrito
    if (INTENT_KEYWORDS.view_cart.some(keyword => message.includes(keyword))) {
        intent.type = 'view_cart';
        return intent;
    }
    
    // Detectar finalizar pedido
    if (INTENT_KEYWORDS.finalize_order.some(keyword => message.includes(keyword))) {
        intent.type = 'finalize_order';
        return intent;
    }
    
    // Detectar vaciar carrito
    if (INTENT_KEYWORDS.clear_cart.some(keyword => message.includes(keyword))) {
        intent.type = 'clear_cart';
        return intent;
    }
    
    // Detectar eliminar del carrito
    if (INTENT_KEYWORDS.remove_from_cart.some(keyword => message.includes(keyword))) {
        const numbers = message.match(/\d+/g);
        if (numbers && numbers.length > 0) {
            intent.type = 'remove_from_cart';
            intent.productNumber = parseInt(numbers[0]);
            return intent;
        }
    }
    
    // Detectar tipo de intención
    for (const [type, keywords] of Object.entries(INTENT_KEYWORDS)) {
        if (['store_selection', 'greeting', 'add_to_cart', 'view_cart', 'finalize_order', 'clear_cart', 'remove_from_cart', 'back', 'continue_shopping', 'view_all'].includes(type)) {
            continue; // Ya procesados
        }
        if (keywords.some(keyword => message.includes(keyword))) {
            intent.type = type;
            break;
        }
    }
    
    // Si el mensaje es solo un número, podría ser agregar al carrito o seleccionar categoría
    const justNumber = message.trim().match(/^\d+$/);
    if (justNumber) {
        intent.type = 'select_number';
        intent.productNumber = parseInt(justNumber[0]);
    }
    
    // Detectar categoría
    for (const [category, keywords] of Object.entries(CATEGORIES)) {
        if (keywords.some(keyword => message.includes(keyword))) {
            intent.category = category;
            break;
        }
    }
    
    // Extraer nombre de producto (palabras que no son keywords)
    const words = message.split(/\s+/);
    const allKeywords = [
        ...Object.values(INTENT_KEYWORDS).flat(),
        ...Object.values(CATEGORIES).flat(),
        'de', 'el', 'la', 'los', 'las', 'un', 'una', 'que', 'cual', 'como'
    ];
    
    const productWords = words.filter(word => 
        !allKeywords.some(keyword => word.includes(keyword))
    );
    
    if (productWords.length > 0) {
        intent.productName = productWords.join(' ');
    }
    
    return intent;
}

