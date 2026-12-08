# 🌿 SlimSmart AI

Adelgaza con cabeza. Come equilibrado.

App web instalable (PWA) que funciona **sin conexión** en Android, iPhone y ordenador. No necesita servidor ni cuentas: todos los datos se guardan solo en el dispositivo del usuario.

## Funciones

- **Perfil y cálculo**: metabolismo basal (Mifflin–St Jeor), gasto diario, objetivo calórico (déficit de 500 kcal con mínimo de seguridad de 1200/1500 kcal), IMC, agua recomendada, macronutrientes y tiempo estimado hasta el peso deseado.
- **Avisos de seguridad**: sin déficit si hay bajo peso; aviso si el peso deseado es poco saludable.
- **Menú semanal de 7 días** con cantidades ajustadas automáticamente a tus calorías, kcal por alimento y por día.
- **Hoy**: anillo de calorías, marcar comidas hechas, contador de agua, registro rápido de peso.
- **SmartCoach**: consejos según tu día (calorías restantes, agua, tendencia de peso).
- **Lista de la compra** de la semana, marcable y para compartir/copiar.
- **Progreso**: gráfico de peso con línea objetivo e historial.
- **Idiomas**: español, rumano e inglés.
- Exportar/importar datos (JSON), modo oscuro automático.

## Probar en local

```bash
npm start            # abre http://localhost:8080
npm test             # pruebas de la lógica de cálculo
```

## Publicar (para que se pueda descargar/instalar)

### 1. GitHub Pages (gratis)
1. Fusiona esta rama en `main`.
2. En GitHub: **Settings → Pages → Source: GitHub Actions**.
3. Cada push a `main` ejecuta las pruebas y publica en `https://<usuario>.github.io/SlimSmart-AI/`.
4. Desde el móvil, abre ese enlace → **"Instalar app"** (Android/Chrome) o **Compartir → Añadir a pantalla de inicio** (iPhone/Safari).

### 2. Google Play Store (opcional)
1. Con la web ya publicada, entra en <https://www.pwabuilder.com>, pega la URL y elige **Android**.
2. Descarga el paquete `.aab` generado y súbelo a Google Play Console (cuenta de desarrollador: pago único de 25 $).
3. Al ser una app de salud, Play pedirá una política de privacidad: la app no recoge datos, todo queda en el dispositivo.

## Estructura

```
index.html            interfaz
css/styles.css        estilos (claro/oscuro)
js/data.js            alimentos (kcal/macros por 100 g) y plantillas de menú
js/calc.js            cálculos (probados en tests/)
js/i18n.js            textos es/ro/en
js/app.js             lógica de la interfaz y almacenamiento local
sw.js                 funcionamiento sin conexión
manifest.webmanifest  datos de instalación
```

## Aviso

Valores estimativos con fines informativos. No sustituyen el consejo de un médico o dietista-nutricionista.
