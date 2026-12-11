# FarmaStock 360

Aplicación local de inventario con Angular 19 y Node.js 24. Usa SQLite mediante node:sqlite.

## Inicio

Desde la carpeta que contiene package.json, ejecuta npm ci. Inicia npm run api y npm start en terminales separadas. Abre http://localhost:4200. También puedes usar docker compose up --build en http://localhost:8080. No ejecutes las dos variantes sobre la misma base a la vez.

En el primer inicio crea el administrador en el equipo local antes de compartir el servicio. Usa una contraseña única de 12 a 128 caracteres. El primer registro disponible obtiene privilegios completos. Las sesiones duran ocho horas y se pierden al reiniciar la API.

## Operación

- El administrador gestiona usuarios, productos, categorías, proveedores y respaldos. Suspender una cuenta cierra sus sesiones.
- El empleado consulta datos, exporta informes y registra movimientos. Los lectores de códigos que funcionan como teclado pueden escribir en la búsqueda y el formulario de producto.
- Cada SKU identifica un registro con un lote. La baja conserva el historial. El panel calcula el valor al costo en soles, considera crítico el stock igual o inferior al mínimo y avisa sobre vencidos y vencimientos a 30 días.
- Excel descarga el inventario filtrado. Para PDF usa Imprimir / PDF y elige Guardar como PDF. Las fotos opcionales admiten PNG, JPEG o WebP de hasta 64 KB.

## Persistencia

La primera ejecución importa db.json a data/farmastock.sqlite. Después solo se modifica SQLite. La variable DATA_DIR permite cambiar la carpeta. La API crea una copia auto-AAAA-MM-DD.sqlite al iniciar y comprueba cada hora si corresponde otra por fecha UTC. Configuración permite generar copias manuales. No se borran automáticamente. Protege y copia estos archivos fuera del equipo, incluyen los datos de acceso en forma de hashes con sal.

Para restaurar, detén la API, guarda una copia aparte de la base actual y coloca una copia del respaldo elegido con el nombre farmastock.sqlite en data. Reinicia la API y verifica usuarios y saldos.

## Comprobaciones y alcance

npm run build compila la web. npm run test:api usa una base temporal. npm test -- --watch=false --browsers=ChromeHeadless ejecuta las pruebas Angular con Chrome instalado.

Uso local. Antes de publicar se requiere configurar HTTPS con HTTPS=1 en la API, revisar accesos, proteger las copias y definir recuperación de contraseñas. El panel carga el conjunto de datos completo. Para grandes volúmenes conviene paginar en el servidor. El informe PDF original es histórico.