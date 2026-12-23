# Cambios

## 0.4.0 — 23 de diciembre de 2026

Rediseño completo de la app, con la misma esencia.

### Novedades
- Tutorial de la primera vez: doce notas de copiloto sobre las pantallas de verdad, que marcan lo que se rellena solo. Se repite desde Ajustes → Tú.
- Inicio con tu pase de piloto (coche más usado, mejor vuelta y nivel) y un menú nuevo ordenado por grupos.
- Garaje en 3D: armario de madera con llaves hechas a partir de fotos reales. Los coches de carreras llevan una etiqueta de boxes con el volante de su categoría.
- Telemetría: guarda las vueltas de los 3 rivales más rápidos de cada sesión para compararlas con la tuya (Le Mans Ultimate, rFactor 2, Automobilista 2, RaceRoom e iRacing).
- Periféricos: tu volante real girando en pantalla, tu equipo de MOZA Pit House y los pedales T-LCM por USB.
- Mods: estantería con las carátulas de los juegos, carátulas propias y botón para abrir la carpeta del juego.
- Crono GPS con la pista dibujada y una pantalla de conducción sin menús.

### Mejoras
- Sesión rediseñada: banderas más grandes, temperaturas por zona de cada rueda y vueltas que te quedan de gasolina.
- Tabla de tiempos con podio, trazado y la foto de cada coche sacada del juego. Se ordena por modelo de coche, no por equipo.
- Telemetría a pantalla completa, Actividades como cuaderno mensual y Estadísticas más claras.
- Camiones con tu camión en grande y el mapa real en el albarán. American Truck Simulator queda como «Próximamente».
- README nuevo, con fotos nuevas y todo lo que se rellena solo.

### Arreglos
- El botón del menú ya no tapa el título de la pantalla.
- La tabla de vueltas ya no sale repetida en Localizaciones.

## 0.3.0 — 23 de diciembre de 2026

Reescritura de la app por dentro, con las mismas pantallas y el mismo estilo.

### Mejoras
- Un solo programa lee todos los simuladores: usa unos 25 MB de memoria en vez de casi 600 MB.
- Arranca más ligera: de entrada carga 302 KB en vez de 1,04 MB, y los modelos de IA solo cuando hacen falta.
- Electron 45. La ventana recuerda su tamaño y su sitio.
- Camiones: el destino se ve en el mapa, el dinero por km lleva decimales, se respetan tus unidades y los filtros se conservan al volver de una entrega.
- Repetición de la vuelta más fluida; la vista 3D descansa cuando está en pausa.
- Tramos se generan un 28 % más rápido, y «Sentido inverso» también cambia salida y meta.
- Ajustes más claros, un solo color principal y filtros del garaje con su nombre.
- Móvil: títulos primero, desplegables alineados, opciones legibles y la radio del ingeniero sin aplastarse.
- Conexión con el móvil más protegida.

### Arreglos
- Copias de seguridad con muchas vueltas: ya se recuperan. Borrar tiempos ya no estropea la copia.
- «Borrar todo» borra también camiones, vídeos y ajustes.
- Editar una actividad o un circuito ya no pierde datos.
- La vuelta guiada y entrenar una curva funcionan, y el diagnóstico empareja bien las curvas.
- El trayecto GPS no se pierde si falla el guardado, y guarda la velocidad máxima.
- La «Última sesión» de Inicio es la correcta.
- La clase del coche ya no sale cortada en Sesión.

## 0.2.2 — 22 de diciembre de 2026

### Novedades
- Estadísticas → Carreras: al pulsar tu mejor tiempo se despliega el vuelta a vuelta, con la diferencia y los sectores.
- Sesión: desgaste de neumáticos y gasolina de los rivales, cuando el simulador lo da (Le Mans Ultimate y rFactor 2).
- Sesión: se queda con la última sesión aunque cierres el juego o la app.
- Telemetría: tu vuelta óptima, montada con tus mejores tramos, para compararla con la mejor.

### Arreglos
- La 0.2.1 no abría: la ventana se quedaba en negro. Si la instalaste, instala esta encima; tus datos se conservan.
- Sesión se ve bien en pantalla completa y a media pantalla.
- Los coches de carreras que añade el juego cuelgan la etiqueta de boxes, no una llave de calle.

## 0.2.1 — 22 de diciembre de 2026

### Novedades
- Camiones 3D: el botón «Crear camiones 3D desde tu ETS2» los genera en tu PC con los archivos de tu juego (camiones, remolques, cargas y logotipos de empresa). Tarda unos minutos y ocupa cerca de 600 MB.

### Arreglos
- Sesión: la tabla de tiempos ya no sale aplastada contra un lado.

## 0.2.0 — 22 de diciembre de 2026

### Novedades
- Apartado Sesión en directo: tabla de tiempos con categorías y sectores, mapa, ruedas, gasolina y banderas.
- Estadísticas de carreras con copas, y las clasificaciones de qualy y carrera guardadas.
- Telemetría rediseñada: arrastra para recorrer la vuelta, con satélite y la cámara girando con el coche.
- Circuitos de los simuladores y muchos circuitos reales en el mapa por satélite.
- iRacing, Le Mans Ultimate, rFactor 2, RaceRoom y Automobilista 2.
- Automobilista 2: presiones, temperatura de la rueda por zonas, reparto de frenada, sectores y tiempo restante.
- Llaveros: los coches de carreras llevan etiqueta de boxes, cada uno de un color.
- Animaciones y transiciones en toda la app.
- Aviso legal en Ajustes y en el README.

### Arreglos y mejoras
- La tabla de tiempos muestra siempre la miniatura del coche y las columnas quedan cuadradas.
- Actividades más claro.
- Banderas amarillas en Le Mans Ultimate.
- Automobilista 2 ya no dice «sin daños» cuando el juego no da ese dato.
- La app instalada ocupa menos: modelos 3D comprimidos y sin idiomas que no se usan.
- El instalador ya no incluye archivos sacados de ETS2 (imágenes y camión 3D) y baja de 495 a 291 MB.
