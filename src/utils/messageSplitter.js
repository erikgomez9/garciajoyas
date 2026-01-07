// Utilidad para dividir mensajes largos (WhatsApp tiene límite de 4096 caracteres)
const MAX_MESSAGE_LENGTH = 4000; // Dejamos margen

/**
 * Divide un mensaje largo en múltiples mensajes
 */
export function splitMessage(text) {
    if (text.length <= MAX_MESSAGE_LENGTH) {
        return [text];
    }
    
    const messages = [];
    const lines = text.split('\n');
    let currentMessage = '';
    
    for (const line of lines) {
        // Si agregar esta línea excede el límite, guardar el mensaje actual
        if (currentMessage.length + line.length + 1 > MAX_MESSAGE_LENGTH) {
            if (currentMessage) {
                messages.push(currentMessage);
                currentMessage = '';
            }
            
            // Si una línea sola es muy larga, dividirla
            if (line.length > MAX_MESSAGE_LENGTH) {
                const chunks = line.match(new RegExp(`.{1,${MAX_MESSAGE_LENGTH}}`, 'g')) || [];
                messages.push(...chunks);
            } else {
                currentMessage = line;
            }
        } else {
            currentMessage += (currentMessage ? '\n' : '') + line;
        }
    }
    
    if (currentMessage) {
        messages.push(currentMessage);
    }
    
    return messages;
}





















