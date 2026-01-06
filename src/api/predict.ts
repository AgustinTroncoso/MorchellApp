/**
 * API de predicción con timeout y manejo de errores
 * Endpoint: http://10.0.2.2:5000/predict (IP especial del emulador Android)
 */

export interface ApiPredictionResponse {
  resultado: 'Es morchella' | 'No es morchella';
  confianza: number;
  probabilidad_morchella: number;
  probabilidad_no_morchella: number;
  model_source: string;
}

export interface ApiError {
  error: string;
  status?: number;
}

const API_ENDPOINT = 'http://10.0.2.2:5000/predict';
const TIMEOUT_MS = 10000; // 10 segundos

// IPs alternativas para probar si 10.0.2.2 no funciona:
// - Emulador Android Studio: 10.0.2.2
// - Emulador Genymotion: 10.0.3.2  
// - Dispositivo físico en la misma red: 192.168.1.96 (tu IP de Wi-Fi)
// - Otra opción si usas WSL: ip addr show eth0 | grep inet

/**
 * Crea FormData con la imagen para enviar al endpoint
 */
function createImageFormData(imageUri: string): FormData {
  const formData = new FormData();
  
  // Extraer el nombre y tipo de archivo de la URI
  const uriParts = imageUri.split('.');
  const fileType = uriParts[uriParts.length - 1].toLowerCase();
  
  // Mapear extensión a MIME type
  const mimeTypes: Record<string, string> = {
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'png': 'image/png',
    'bmp': 'image/bmp',
  };
  
  const mimeType = mimeTypes[fileType] || 'image/jpeg';
  
  formData.append('imagen', {
    uri: imageUri,
    name: `photo.${fileType}`,
    type: mimeType,
  } as any);
  
  return formData;
}

/**
 * Realiza la petición al endpoint con timeout
 */
async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  
  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    return response;
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
}

/**
 * Envía la imagen al endpoint de predicción
 * @throws Error si la petición falla (para activar fallback)
 */
export async function predictImage(imageUri: string): Promise<ApiPredictionResponse> {
  if (!imageUri) {
    throw new Error('URI de imagen no válida');
  }
  
  try {
    console.log(`[API] Intentando conectar a: ${API_ENDPOINT}`);
    console.log(`[API] URI de imagen: ${imageUri}`);
    
    const formData = createImageFormData(imageUri);
    
    const response = await fetchWithTimeout(
      API_ENDPOINT,
      {
        method: 'POST',
        body: formData,
        headers: {
          'Accept': 'application/json',
          // No establecer Content-Type manualmente, FormData lo hace automáticamente
        },
      },
      TIMEOUT_MS
    );
    
    console.log(`[API] Respuesta recibida - Status: ${response.status}`);
    
    // Manejar errores HTTP
    if (!response.ok) {
      const errorText = await response.text().catch(() => 'Error desconocido');
      
      if (response.status === 400) {
        throw new Error(`Formato de imagen inválido: ${errorText}`);
      } else if (response.status === 500) {
        console.warn('[API] Error 500 del servidor:', errorText);
        throw new Error('Error interno del servidor (el modelo puede no estar cargado)');
      } else {
        throw new Error(`Error del servidor (${response.status}): ${errorText}`);
      }
    }
    
    const data = await response.json();
    
    // Validar que la respuesta tiene el formato esperado
    if (!data.resultado || typeof data.confianza !== 'number') {
      throw new Error('Respuesta del servidor con formato inválido');
    }
    
    return data as ApiPredictionResponse;
    
  } catch (error: any) {
    // Categorizar errores para mejor debugging
    if (error.name === 'AbortError') {
      throw new Error(`Timeout: El servidor no respondió en ${TIMEOUT_MS / 1000} segundos`);
    } else if (error.message?.includes('Network request failed')) {
      throw new Error('Error de red: Servidor no disponible');
    } else if (error.message?.includes('Failed to fetch')) {
      throw new Error('No se pudo conectar con el servidor');
    } else {
      // Re-lanzar el error original
      throw error;
    }
  }
}

export default {
  predictImage,
};
