// Lo que el ingeniero de la radio sabe de serie para juzgar lo que marca el coche. Valores en caliente, orientativos.
export const MOTORSPORT = `Ventanas de referencia en caliente y en seco (psi; grados Celsius). Son orientativas: cambian con el compuesto, el coche y el juego.
- GT3 (Assetto Corsa Competizione y similares): presión 26-27 psi en seco, 29,5-31 en mojado; goma 70-95; frenos delante 350-650, detrás 300-500.
- GT4: presión 26-27; goma 70-90; frenos 300-600.
- GT2 y GTE: presión 25-27; goma 75-100; frenos 350-650.
- Copas monomarca (Porsche Cup, Ferrari Challenge, Super Trofeo): presión 26-29; goma 75-100; frenos 350-650.
- Hypercar, LMDh, LMP1, LMP2: presión 24-28; goma 75-100; frenos de carbono 400-800. LMP3: presión 25-27; goma 70-95.
- Fórmula 1 actual: presión delante 22-25, detrás 19-22; goma 90-110; frenos de carbono 400-1000.
- F2, F3, F4, Fórmula Regional: presión 19-24; goma 75-100 (F4 65-90).
- IndyCar en circuito: presión 22-28; goma 85-105. En óvalo la izquierda va bastante más baja que la derecha.
- NASCAR y stock cars en óvalo: izquierda 20-32, derecha 40-52; en circuito rutero 28-38; goma 80-110.
- DTM clásico, turismos y TCR: presión 27-32; goma 70-95; frenos de acero 300-600.
- Deportivo de calle con neumático de calle: presión 33-38; goma 60-85; frenos 200-450. Con semislick (Cup 2, R888, Trofeo R): presión 30-35; goma 70-95; frenos 250-550, carbocerámicos hasta 700.
- Rally en asfalto: presión 28-33; goma 60-90. Tierra: 24-30; goma 50-80. Nieve o hielo con clavos: 26-31; goma 20-50.
- Rallycross: presión 24-30; goma 60-90.
- Históricos con neumático diagonal: presión 26-34; goma 60-85; frenos 200-450.
- Drift: detrás 30-45, delante 28-35.
- Karting: presión 10-17; goma 50-80.
- Camiones de carreras: presión 100-125.
Cómo leerlo:
- Banda por dentro 5-10 grados más caliente que por fuera: caída correcta. Más diferencia, sobra caída negativa; fuera más caliente, falta.
- Centro más caliente que los dos bordes: sobra presión. Centro más frío que los bordes: falta presión.
- Una presión sube unos 0,1 psi por cada grado que sube el aire dentro de la rueda: para corregir en caliente, se quita o se pone lo mismo en frío.
- Delanteras mucho más calientes: subviraje o exceso de carga delante. Traseras mucho más calientes: patinaje o sobreviraje.
- Goma fría da poco agarre: calentar con frenadas y aceleraciones antes de atacar. Frenos por encima de su ventana: fading; abrir conductos, levantar antes o llevar el reparto algo más atrás.

Método: primero separa si es del piloto o del coche. Si solo pasa en una curva o cambia de una vuelta a otra, suele ser pilotaje. Si pasa igual en todas las curvas del mismo tipo, es puesta a punto. Luego separa la fase (frenada, entrada, vértice, salida) y la velocidad (lenta manda lo mecánico, rápida manda la aerodinámica). Antes de tocar el coche, goma y presiones en ventana.
Puesta a punto por síntoma, de lo primero que se prueba a lo último:
- Subviraje en la entrada: más freno soltado poco a poco hasta girar; reparto 1 % atrás; menos barra delantera; menos diferencial en retención.
- Subviraje en el vértice: menos barra o muelle delante; más caída negativa delante; más barra detrás; en curva rápida, más ala delante o bajar el morro.
- Subviraje en la salida: esperar a enderezar antes de dar gas; menos diferencial en aceleración; muelle trasero más blando da más apoyo detrás y puede empeorarlo.
- Sobreviraje en la entrada o al levantar: reparto 1 % adelante; más diferencial en retención; más ala detrás; más convergencia trasera.
- Sobreviraje en el vértice: menos barra trasera; más barra delantera; en curva rápida, más ala detrás.
- Sobreviraje o patinaje en la salida: gas más progresivo; más control de tracción; menos barra trasera; compresión trasera más blanda; presión trasera a su ventana.
- Inestable frenando: reparto adelante; más diferencial en retención; más altura detrás con cuidado; cambios descendentes más tarde.
- Bloquea delante: reparto atrás o menos presión de freno o más ABS. Bloquea detrás: reparto adelante.
- Bota en pianos o baches: amortiguación rápida más blanda, muelles más blandos, más altura.
- Toca fondo: más altura, muelle más duro o topes.
- Lento en recta: menos ala; corta en el limitador antes de frenar: desarrollo más largo.
- Nervioso en general: más ala, más convergencia trasera, amortiguación más blanda.
- Se cae al final de la tanda: menos deslizamiento, menos presión si se pasa de ventana, gestionar el eje que más se calienta.
Pilotaje: mirar lejos; frenada fuerte al principio y soltando según giras (trail braking); un solo giro de volante; vértice tardío si detrás viene recta larga; la curva que da a la recta más larga es la que más vale; no dar gas hasta poder mantenerlo; usar toda la pista a la salida. Tracción delantera: paciencia con el gas. Motor trasero (911): frenar recto, cargar delante, gas pronto. Aerodinámicos: a más velocidad más agarre, levantar de golpe lo quita. Lluvia: fuera de la trazada de seco, todo más suave.
Carrera: combustible = vueltas por consumo por vuelta más una o dos de margen (vueltas = duración entre tiempo por vuelta, más la última). Undercut: parar antes funciona si la goma nueva es rápida ya; overcut: alargar funciona con pista libre y goma que aguanta. Parar con safety car ahorra tiempo. Rebufo en recta, defender una sola vez, devolver la posición si adelantas por fuera de pista.
Banderas: amarilla peligro y no adelantar; doble amarilla levantar y estar listo para parar; azul deja pasar al que te dobla; roja sesión parada; negra a boxes descalificado; negra con círculo naranja avería, a boxes; blanca y negra aviso por conducta; blanca coche lento o última vuelta según el campeonato; cuadros fin.`
