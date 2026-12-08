# ALTOKKE MÓVIL

**Tu mototaxi, cuando lo necesites.**

ALTOKKE MÓVIL conecta a pasajeros y conductores de mototaxis. Es un proyecto académico del curso **Programación de Aplicaciones Móviles** de Ingeniería de Sistemas, Universidad Nacional Toribio Rodríguez de Mendoza de Amazonas (UNTRM).

- **Pasajeros:** registro y verificación de identidad, selección de origen y destino, solicitud y seguimiento del viaje, chat, historial, calificación y soporte.
- **Conductores:** registro y presentación de documentos, consulta del estado de aprobación, gestión de solicitudes y del viaje activo, historial, ganancias y billetera. La recarga de prueba con OpenPay requiere Android y un comercio de sandbox configurado.
- **Cuenta y avisos:** acceso por correo o Google, recuperación de contraseña y notificaciones de viaje. La disponibilidad de estas integraciones depende de la configuración del entorno.

## Instalar en Android

1. Abre la [página web oficial de ALTOKKE](https://altokkeperu.vercel.app/) en el dispositivo Android.
2. Cuando esté habilitada la descarga, usa el enlace del portal para obtener el **APK oficial**.
3. Abre el archivo descargado y sigue las indicaciones de Android. Si el sistema lo solicita, autoriza temporalmente la instalación desde el navegador o gestor de archivos que abrió el APK.

El portal es el canal previsto para la descarga directa. Consulta allí la disponibilidad del APK. La versión de instalación directa se ejecuta sin Metro ni Expo Go.

## Tecnologías y estructura

| Área | Tecnologías |
| --- | --- |
| Aplicación | React Native 0.88.1, React 19.3.0, Expo SDK 58, TypeScript 6.0.3 y Expo Router |
| Estado e interfaz | Zustand, TanStack Query v5, React Hook Form, Yup y FlashList |
| Backend | Supabase Auth, PostgreSQL con RLS y RPC, Realtime, Storage y Edge Functions en Deno |
| Dispositivo e integraciones | Expo Location, Expo Notifications, SecureStore, React Native Maps y respaldo con MapLibre en Android |
| Compilación y calidad | Expo EAS Build, GitHub Actions, ESLint, TypeScript y node:test |

```text
src/app/         # Rutas y layouts de Expo Router
src/features/    # Autenticación, pasajeros, conductores, viajes, finanzas, avisos y soporte
src/shared/      # Clientes, componentes, hooks, tipos y utilidades comunes
supabase/        # Configuración de Supabase, migraciones SQL y Edge Functions
modules/         # Integración nativa de OpenPay para Android
plugins/         # Plugins de configuración nativa
assets/          # Imágenes, iconos y sonidos
tests/           # Pruebas unitarias, de contrato y escenarios k6
docs/            # Manuales y guía de distribución
```

## Configurar el entorno de desarrollo

`develop` es la rama de trabajo e integración. `main` es la rama principal y la referencia para la presentación final. Para reproducir la entrega, consulta `main` una vez integrados los cambios y verifica el commit asociado al artefacto en EAS Build.

Se requiere **Git**, **Node.js 24 con npm** (versión de Node usada en CI), un dispositivo o emulador compatible y acceso a un entorno Supabase con las migraciones, políticas, buckets y funciones del proyecto. Para una compilación nativa local se requiere el SDK de Android o Xcode para iOS. El siguiente comando clona `develop` para trabajar en el proyecto. Para consultar el código de la entrega final, usa `--branch main`.

```bash
git clone --branch develop https://github.com/hellen-mas/Altokke_movil.git
cd Altokke_movil
npm ci
```

Crea un archivo `.env` local a partir de [`.env.example`](.env.example) y completa los valores de tu entorno:

| Variable | Uso |
| --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | URL del proyecto Supabase |
| `EXPO_PUBLIC_SUPABASE_KEY` | Clave pública del cliente. Se admite `EXPO_PUBLIC_SUPABASE_ANON_KEY` como alternativa |
| `GOOGLE_MAPS_API_KEY` | Opcional. Clave del SDK de Maps para Android, restringida al paquete y al certificado de firma. Se admite el nombre anterior `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY`. Sin clave, Android usa MapLibre |
| `EXPO_PUBLIC_OPENPAY_SANDBOX` | Opcional. Debe ser `true` para habilitar recargas de prueba |
| `EXPO_PUBLIC_OPENPAY_MERCHANT_ID`, `EXPO_PUBLIC_OPENPAY_PUBLIC_KEY` | Identificadores públicos del comercio de sandbox para tokenización |

Las variables `EXPO_PUBLIC_*` son visibles en el cliente. Gestiona los tokens privados, las claves de servidor y `SUPABASE_SERVICE_ROLE_KEY` en los secretos de las Edge Functions. Mantén fuera de Git los archivos `.env` reales y las claves de firma. Para compilar en EAS, carga las variables que necesite la aplicación en el entorno EAS correspondiente al perfil; configura OAuth, notificaciones y los proveedores externos en sus servicios respectivos.

Para iniciar Metro en desarrollo:

```bash
npm run start
```

Con un cliente de desarrollo instalado, puedes apuntar Metro a ese cliente mediante `npx expo start --dev-client`. Los scripts `npm run android` y `npm run ios` ejecutan la compilación nativa local de Expo para cada plataforma. La instalación para usuarios se realiza con el artefacto de EAS Build.

## Compilar y distribuir con Expo EAS Build

El equipo necesita una cuenta de Expo con acceso al proyecto y las credenciales de firma de Android correspondientes a **`pe.altokke.movil`**. El [`eas.json`](eas.json) configura la versión de la aplicación en EAS y estos perfiles:

| Perfil | Configuración en Android | Uso |
| --- | --- | --- |
| `development` | Cliente de desarrollo y distribución interna | Desarrollo con Metro y pruebas de módulos nativos |
| `preview` | APK y distribución interna | Instalación y verificación autónomas. Es el perfil del APK destinado al portal |
| `production` | AAB y autoincremento habilitado | Preparación para Google Play. Un envío explícito con el perfil `production` apunta a la pista `internal` |

```bash
npm install --global eas-cli
eas login
eas build --platform android --profile preview
```

Descarga el APK desde el detalle de la compilación en EAS. Registra perfil, commit, versión y firma, y comprueba el arranque y los flujos principales en un Android con Metro detenido. Una vez validado, habilita su enlace en la [web oficial](https://altokkeperu.vercel.app/). Para generar el AAB, utiliza `eas build --platform android --profile production`. El envío a Google Play es una operación separada de la compilación. [Guía de EAS Build](https://docs.expo.dev/build/setup/) · [Compilación e instalación de APK](https://docs.expo.dev/build-reference/apk/)

## Verificación y colaboración

El [workflow de PR](.github/workflows/validar-pr.yml) ejecuta `npm ci`, `npm run lint`, `npx --no-install tsc --noEmit` y `node --test tests/unit/*.test.js`. Consulta las [ramas](https://github.com/hellen-mas/Altokke_movil/branches), el [historial de develop](https://github.com/hellen-mas/Altokke_movil/commits/develop/) y los [Pull Requests](https://github.com/hellen-mas/Altokke_movil/pulls?q=is%3Apr) para rastrear autoría, revisión e integración.

**Equipo:** Jhunior Aldahir Cercado Acuña, Elvita Donina Garro Gómez, Hellen Shanela Mas Tuesta y Juan Carlos Sandoval Núñez.

## Licencia

El repositorio incluye el archivo [`LICENSE`](LICENSE) con el texto MIT y su aviso de copyright. Conserva los avisos y respeta las condiciones de los recursos de terceros, incluido el SDK de OpenPay empaquetado como AAR.
