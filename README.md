# DINAC Cargo Control - Cámara Frigorífica 🧊

Sistema profesional de control de inventario para la cámara frigorífica de DINAC. Integrado con lectura OCR IATA, sistema SGD y trazabilidad de guías aéreas.

## 🚀 Características
- **Escaneo Inteligente**: Lectura de manifiestos mediante IA (Tesseract.js).
- **Importador SGD**: Carga masiva desde reportes oficiales de la DINAC.
- **Seguimiento Logístico**: Control de ingreso, depósito y despacho (OUT).
- **Multi-usuario**: Roles diferenciados para Operadores y Administradores.
- **Portal SGD Embebido**: Acceso directo al sistema oficial desde la aplicación.

## 🛠️ Instalación Local
1. Tener instalado [Python 3.x](https://www.python.org/).
2. Clonar este repositorio.
3. Ejecutar el servidor:
   ```bash
   python server.py
   ```
4. Abrir en el navegador: `http://localhost:5000`

## 📊 Estructura del Proyecto
- `index.html`: Interfaz de usuario y lógica visual.
- `main.js`: Motor de procesamiento, OCR e importación de datos.
- `server.py`: Servidor backend para sincronización y persistencia.
- `dinac_database.json`: Base de datos local (JSON).

---
Desarrollado para la optimización logística de la terminal de carga DINAC.
