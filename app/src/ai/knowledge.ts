// Lo que sabe un ingeniero de pista, por temas. Solo viajan a la IA los que vienen a cuento de la pregunta, el coche o el circuito:
// así el ingeniero sabe mucho y cada pregunta gasta poco cupo.
import { plain } from '../lib/text'
import { CATEGORIES } from './categories'
import { FACTS } from './facts'
import { SRC, type Source, type SourceId } from './sources'
import { TECHNICAL } from './technical'

type Topic = { id: string; when: RegExp; text: string }

const TOPICS: Topic[] = [
  {
    id: 'incidentes',
    when: /trompo|trompe|bloque|choque|choqu|golpe|accidente|derrap|se me (fue|va)|perdi el coche|sobrevir|\bplano en|flat/,
    text: `TROMPOS, BLOQUEOS Y CHOQUES. Trompo: la trasera pierde más agarre que la delantera. Causas habituales: gas de golpe con el volante girado (más par del que aguanta la rueda trasera), levantar el pie de golpe en plena curva (la trasera se descarga), frenar fuerte y girar a la vez (la trasera se aligera), bloquear las traseras, o un piano o un bache que desequilibra. Si el coche se te va, mira hacia donde quieres ir, contravolante a la misma velocidad que gira la cola, y no levantes de golpe ni pises el freno a fondo. Si no lo recuperas, embrague y freno hasta parar fuera de la trazada y mira antes de volver. Bloqueo de ruedas: la rueda deja de girar mientras el coche sigue; se pierde agarre y la frenada se alarga, y se hace un plano en el neumático que da vibración el resto del stint. Se evita apretando el pedal en progresivo (rápido al principio, sin patada, y soltándolo al ir perdiendo velocidad), con el reparto de frenos bien (más delante estabiliza, pero bloquea las delanteras), con el neumático en temperatura y sin frenar fuerte con el volante girado. Con ABS no se bloquea, pero un ABS que salta siempre indica frenada por encima del agarre. Choque: casi siempre viene de frenar tarde, de un trompo no controlado, de no mirar por dónde va el de delante o de pisar un piano alto; después de un choque se revisan el daño aerodinámico y la suspensión antes de apretar, porque cambian el equilibrio del coche. Tras un golpe, vuelve a ritmo con vueltas tranquilas.`,
  },
  {
    id: 'fisica',
    when: /subvir|sobrevir|agarre|grip|transferencia|equilibrio|balance|limite|circulo|friccion|aerodin|carga aero|downforce|rake|por que (se|el|la|me)|neutro|peso/,
    text: `FÍSICA DEL COCHE. El agarre de cada rueda es limitado y se reparte entre frenar, girar y acelerar (círculo de fricción): si pides todo a la vez, la rueda se pasa. Frenando se carga el eje delantero, acelerando el trasero, girando el exterior. Cargar un eje le da agarre pero descarga el otro: por eso soltar el freno de golpe en la entrada descarga el morro (subviraje) y levantar en plena curva descarga el eje trasero (sobreviraje de levantada). Subviraje es que el eje delantero se agota antes que el trasero; sobreviraje, al revés. En lento manda el agarre mecánico (muelles, barras, diferencial, caída); en rápido manda la aerodinámica y la altura. La carga aerodinámica crece con el cuadrado de la velocidad: a 100 km/h es una cuarta parte que a 200. Un coche de motor trasero tracciona de salida pero se desequilibra si levantas en una curva rápida; uno de tracción delantera aguanta la entrada pero subvira con el gas. Más peso o más altura del centro de gravedad, más transferencia y más reacción lenta. Los neumáticos dan su máximo con un pequeño deslizamiento: pasarse del límite es más lento que quedarse un 2 % por debajo.`,
  },
  {
    id: 'debrief',
    when: /error|fallo|hago mal|que mejor|mejorar mi|donde pierd|pierdo|perdid|debrief|analisis de mi|analiza mi|que cambio/,
    text: `CÓMO HACE EL DEBRIEF UN INGENIERO. Orden fijo: 1) buscar dónde se pierde el tiempo comparando con una vuelta de referencia (la propia mejor o la de un piloto más rápido) con el eje en distancia, no en tiempo, para que frenadas y vértices coincidan; la pendiente del delta dice dónde se pierde más rápido, no su altura. 2) Ir a esa curva y leer la velocidad en tres partes: entrada, mínimo (altura y posición) y salida. 3) Mirar después freno, gas, volante y marcha: la velocidad resume el resultado y los pedales dan la causa. 4) Confirmar que el patrón se repite en varias vueltas antes de llamarlo hábito. 5) Dar una sola cosa que probar y volver a medir. Errores de freno: frenar pronto y flojo (pico más bajo y más temprano); soltar el freno de golpe a cero antes de girar (no hay trail braking, el morro se descarga); dos picos antes de girar (duda); frenar más tarde pero llegar al vértice más lento (no compensa); un frenado algo más pronto y suave que da más velocidad mínima NO es error: se mira siempre la velocidad mínima antes de condenar. Errores de gas: hueco sin gas ni freno entre soltar el freno y volver al gas (rueda libre), velocidad que se aplana antes de frenar (levantar el pie despacio en vez de pasar rápido del gas al freno), gas a trompicones en la salida, gas a fondo tarde. Errores de volante: el volante sigue subiendo pero la fuerza lateral no (las delanteras patinan, subviraje: más volante solo frena el coche); correcciones rápidas al abrir el gas (sobreviraje de potencia); volante abierto pasado el vértice sin gas (se sigue girando cuando ya se debería enderezar). Si en una curva se pierde en la entrada, el problema es el freno o la velocidad de entrada; si se pierde en el vértice, la trazada o el exceso de prudencia; si se pierde en la salida, el gas o la trazada anterior. Lo que más tiempo da es casi siempre la salida de la curva que da a la recta más larga. Un piloto no copia el punto de frenada de otro sin copiar lo que viene después: depende de toda la secuencia y del reglaje. Hablar con el piloto: datos concretos (metros, km/h, segundos), una sola corrección por vez, sin reproches, y reconocer lo que hace bien.`,
  },
  {
    id: 'rivales',
    when: /rival|delante|detras|atras|hueco|gap|a cuanto|adelant|alcanz|se acerca|se aleja|defend|undercut|overcut|rebufo|lider/,
    text: `RIVALES Y HUECOS. El hueco entre dos coches se da en segundos, no en metros: depende de la velocidad del tramo. Lo importante es su tendencia por vuelta: si el de delante pierde 0,3 s por vuelta y está a 2,1 s, lo alcanzas en unas siete vueltas si nada cambia; hay que descontar que los últimos segundos son más difíciles por el aire sucio. Un coche a menos de un segundo entra en la ventana de DRS o de rebufo en las rectas; a menos de 0,5 s ya se nota la pérdida de apoyo aerodinámico en curva rápida y el desgaste extra de neumáticos delanteros. Para atacar: llegar con ritmo similar, ahorrar neumático y buscar la curva con mejor salida hacia una recta larga; no se adelanta con una frenada desesperada sino con tracción a la salida. Para defender: cerrar el interior solo una vez por recta, frenar por dentro y sin mover la línea al frenar, y sacrificar la entrada para salir bien. Undercut: parar antes que el de delante para salir con neumático nuevo y ganarle con vueltas rápidas; funciona si el ritmo con nuevo supera al de gastado en más de lo que cuesta la parada. Overcut: alargar la parada cuando el aire limpio da vueltas rápidas con neumático gastado. Si el de detrás se acerca por vuelta, mira si lo hace por ritmo suyo o porque tú pierdes: compara tu vuelta con tu mejor. Un ingeniero avisa del hueco al cruzar meta, una vez por vuelta, con el número y la tendencia.`,
  },
  {
    id: 'telemetria',
    when: /telemetr|traza|grafica|datos|delta|velocidad minima|perfil|analis|lectura|que ves|que me dice|compar/,
    text: `CÓMO LEER LA TELEMETRÍA. Velocidad: el mínimo de cada curva y la velocidad a la que sales importan más que la de entrada; una recta larga después premia la salida. Freno: se busca un pico rápido al principio y una bajada progresiva hasta el vértice; un pico plano y bajo es frenada tímida; un pico alto seguido de un corte brusco, el coche se descarga en la entrada. Gas: lo ideal es llegar a fondo cuanto antes y mantenerlo; escalones o gas que sube y baja en la salida indican patinaje o duda. Volante: una sola curva suave de abrir y cerrar; dientes de sierra son correcciones, es decir, el coche no hace lo que quieres. Marcha: bajar de marcha pasado el pico de freno y no a la vez que frenas fuerte; una marcha más corta en una curva lenta da tracción pero consume la recta siguiente. Delta contra la referencia: pérdidas que aparecen en una curva y siguen creciendo en la recta que sigue son de salida; las que se quedan en la propia curva, de entrada o vértice. El tiempo que se gana frenando tarde casi nunca compensa si pierdes velocidad de vértice: se mira la velocidad cien metros después de la curva, no la frenada.`,
  },
  {
    id: 'curvas',
    when: /curva|horquilla|chicane|apex|vertice|trazada|linea|entrada|salida|frenada|frenar|trail|rotar|rotacion|pianos|bordillo|ciega|peralt/,
    text: `TÉCNICA POR TIPO DE CURVA. Lenta o horquilla: frenar recto, girar tarde, vértice tardío y gas pronto porque da a una recta; el error típico es girar pronto y llegar al vértice sin pista. Media: es la que más se pierde por dudas; un solo giro de volante y gas progresivo desde el vértice. Rápida: no se frena o se roza; manda la confianza, el gas constante y la aerodinámica; levantar de golpe descarga el eje trasero. Chicane: se la trata como una curva recta si se puede, cortando el bordillo en lo que el coche aguante, y se prioriza la salida de la última. Curvas encadenadas: se sacrifica la primera para llegar bien a la segunda si esta lleva a una recta. Curva peraltada: carga el coche y permite más velocidad, se ve que el coche se pega; fuera de peralte (off-camber) pierde agarre, pide entrar más despacio. Curva ciega: referencia fija en el borde de la pista o de un cartel; se ataca poco a poco subiendo el ritmo vuelta a vuelta. Bajada: se frena antes porque el coche empuja; subida: se frena más tarde. Pianos (bordillos): los planos se pueden pisar, los altos desequilibran el coche; en el vértice se pisa el piano interior y en la salida se usa todo el exterior. Trail braking: soltar el freno progresivamente hasta el vértice mantiene el eje delantero cargado y gira el coche; demasiado y el eje trasero se aligera. Trazada: entrada ancha, vértice pegado al interior en el punto de giro más tarde que el geométrico, salida abierta al exterior; con una curva que da a una recta larga se sacrifica la entrada.`,
  },
  {
    id: 'mejorar',
    when: /mejorar|mejoro|practic|entren|constancia|regular|consisten|ritmo|tiempo|segundos|decimas|ideal|mas rapid|mas lent|aprender|\bmental|nervios|\bplan\b|ejercicio|rutina|como (voy|ando|estoy)/,
    text: `CÓMO MEJORAR. Primero regularidad, luego ritmo: no se busca la vuelta rápida hasta tener cinco seguidas dentro de dos décimas. Se trabaja una curva cada vez, empezando por la que da a la recta más larga, porque lo que se gana ahí se repite en toda la recta. Orden de prioridad: la salida de las curvas lentas, las frenadas fuertes y por último las curvas rápidas. Hay que dar 8 o 10 vueltas seguidas sin dejarlas a medias, mirar la vuelta ideal (lo mejor de cada tramo) para saber qué es posible, y repasar los datos entre tandas, no durante. Si pierdes 0,3 s en una curva, no lo busques frenando tarde: comprueba velocidad de salida. Una frenada más tarde que acaba en vértice más lento no es una ganancia. Usa referencias visuales fijas (carteles, bordillos, cambios de asfalto) para repetir punto de frenada y giro. Para bajar de tiempo de forma sostenida: confianza, suavidad con los pedales y el volante, y mirar lejos. Entre cinco y diez minutos de calentamiento al inicio de cada tanda, parar al ver que la concentración baja o que los tiempos empeoran tres vueltas seguidas.`,
  },
  {
    id: 'reglaje',
    when: /reglaje|setup|puesta a punto|barra|estabilizadora|muelle|amortigu|aleron|\bala\b|diferencial|convergencia|caida|reparto|altura|compresion|rebote|rebound|bump|lsd|preload|precarga|ajuste|que (toco|cambio|le toco)/,
    text: `REGLAJE, QUÉ HACE CADA AJUSTE. Barra estabilizadora delantera más dura: menos balanceo delante y más subviraje; trasera más dura: más sobreviraje. Muelles más blandos dan más agarre mecánico en bajas velocidades y baches pero el coche balancea y cabecea más. Amortiguación: el rebote controla lo rápido que se extiende la rueda, la compresión, lo rápido que se comprime; rápida (pianos) más blanda y lenta (balanceo) más dura es lo habitual. Caída negativa: más agarre en curva a costa de frenada y tracción en recta; se mira con la banda interior 5-10 °C más caliente que la exterior. Convergencia (toe): delantera un poco abierta (divergente) da respuesta de giro a costa de estabilidad; trasera cerrada (convergente) da estabilidad; en exceso, las dos calientan la goma. Altura y rake (morro más bajo que la cola): más carga aerodinámica delante, más giro en rápido y menos estabilidad al frenar; demasiado bajo toca fondo. Alerones: más ala, más agarre en curva rápida y menos punta. Diferencial: más bloqueo en aceleración mejora la tracción y empuja el morro hacia fuera; más bloqueo en retención da estabilidad al soltar y puede subvirar en entrada; precarga alta fija el coche pero lo hace rígido en lentas. Reparto de frenos: más delante estabiliza pero bloquea delante y subvira en entrada; más atrás gira mejor pero se va el eje trasero. Un solo cambio por prueba y mismas condiciones: si no, no se sabe qué ha funcionado.`,
  },
  {
    id: 'electronica',
    when: /control de traccion|\btc\b|\babs\b|mapa|\becu\b|electronic|anti ?bloqueo|asistencia|ayuda/,
    text: `ELECTRÓNICA. ABS: evita bloquear y deja pisar fuerte sin pensar, pero alarga la frenada si es muy alto o interviene a destiempo; en frenada con trail braking un ABS bajo permite frenar más tarde con más sensibilidad. Control de tracción: sirve para controlar el patinaje con asfalto mojado o goma gastada; si interviene mucho a la salida, hay más par del que pide la curva: menos gas o más control. Un TC demasiado alto corta la potencia y alarga la salida. Mapa del motor: más agresivo es más potencia pero más consumo y menos tracción; el conservador es el que se usa para ahorrar combustible o con lluvia. En coches con reparto de frenos regulable desde el volante, atrás si hay subviraje en entrada y delante si el coche está inestable al frenar. Estos ajustes se prueban con la goma en su ventana; con goma fría todo parece ir peor.`,
  },
  {
    id: 'neumaticos',
    when: /neumatic|goma|compuesto|degrad|desgaste|graining|blister|temperatura|presion|slick|intermedio|lluvia|mojado|calent|frio|frias|ruedas|banda/,
    text: `NEUMÁTICOS. Cada compuesto tiene una ventana de temperatura: por debajo no agarra, por encima se degrada (granulado o graining si está frío y se resbala; ampollas o blistering si se sobrecalienta por dentro). La presión sube con el calor, así que lo que importa es la presión en caliente. Una rueda que se calienta demasiado pide menos deslizamiento, menos presión o un reglaje que la descargue. Desgaste desigual: dentro muy gastado, demasiada caída negativa; fuera, falta de caída o curvas de carga fuertes; centro muy gastado, demasiada presión. Calentamiento: en la vuelta de salida, frenadas y aceleraciones fuertes y zig-zag; gomas frías hacen perder agarre y llevan a error. Los delanteros sufren con el subviraje y con frenadas fuertes; los traseros, con el patinaje a la salida. Lluvia: la trazada seca se vuelve resbaladiza por la goma depositada; se usa fuera de ella, más suave en volante y pedales. El neumático de intermedio sirve con la pista húmeda y se cambia a slick cuando una trazada seca aguanta; mojado puro cuando hay charcos. Un pinchazo lento se nota en una rueda que cae de presión por sí sola entre vueltas.`,
  },
  {
    id: 'estrategia',
    when: /estrategia|parada|boxes|\bpit\b|undercut|overcut|combustible|gasolina|stint|resistencia|carrera|safety|bandera|salida|clasificacion|qualy|energia|\bers\b|\bdrs\b|push|vsc|neutraliza|largada|doblar|doblado/,
    text: `ESTRATEGIA DE CARRERA. Combustible: vueltas posibles = depósito entre consumo por vuelta; se pide una vuelta de margen y en resistencia dos. Cada 10 kg de gasolina cuestan unas 3 décimas por vuelta en un circuito medio: salir con lo justo es más rápido pero deja sin margen. Parada: pierdes la velocidad del pit limiter por la calle de boxes más el tiempo parado; en un circuito normal se pierde entre 18 y 25 segundos. Undercut: parar antes de tu rival para hacer vueltas rápidas con goma nueva y que él, al parar, salga detrás; funciona si el rival no puede responder y la goma nueva da más de un segundo por vuelta. Overcut: alargar el stint cuando la pista está libre y la goma aguanta. Con safety car o neutralización virtual, la parada sale más barata. Salida: clutch en el punto de mordida, sin patinar, y se mira el tráfico del primer giro; la primera curva se gana con la posición, no con el frenazo. Clasificación: una vuelta de salida para calentar, una vuelta de ataque con espacio libre por delante y una de enfriamiento si se repite. Resistencia: relevos de piloto, la fatiga del piloto, gestionar la noche y el tráfico de coches más lentos, que se doblan en rectas y no en curvas. Híbridos: ERS o MGU despliega en rectas largas y se recarga frenando; el modo de adelantamiento gasta la batería si se usa sin objetivo. DRS: se abre en zonas marcadas a menos de un segundo del coche de delante. Push to pass: usar en la salida de la curva anterior a la recta más larga. Con lluvia que cambia, el cambio a intermedios o slicks se decide por el tiempo de las vueltas de los demás, no por tus sensaciones. Rebufo: entra a dos o tres metros y sal al lado antes de la frenada. Defender una sola vez y sin cambiar de trazada en la frenada. Si adelantas fuera de pista, devuelve la posición.`,
  },
  {
    id: 'oval',
    when: /ovalo|oval|nascar|daytona|stagger|wedge|talladega|indianapolis|pocono|texas/,
    text: `ÓVALOS. Siempre se gira a la izquierda: las ruedas izquierdas llevan menos presión que las derechas y las derechas más caída. Stagger: neumáticos de la derecha con mayor circunferencia para que el coche gire solo. Se ajusta con barras, muelles, cuña (wedge) y peso, que va lo más a la izquierda posible: más cuña hace que el coche gire menos (tight) y menos cuña, que se suelte de atrás (loose). Salir bien de la curva 2 o la 4 manda en la recta. Con tráfico, se corre en grupo y se usa el rebufo; desprenderse del rebufo pierde carga delantera. Se ataca con diferencias de trazada (alta o baja) y se manda al dejar caer la velocidad antes de la curva. Los neumáticos de óvalo envejecen a ritmo constante: las tandas largas se valoran por la caída de rendimiento con el calor de pista.`,
  },
  {
    id: 'rally',
    when: /rally|tierra|grava|nieve|notas|pacenote|copiloto|etapa|tramo|wrc|hielo|barro|clavos/,
    text: `RALLY. Se conduce sobre superficie suelta: la tracción manda y los neumáticos se eligen según la superficie, de grava a asfalto. Se frena antes y en recto, y se lanza el coche con el volante y un toque de freno izquierdo o freno de mano en horquillas. En grava la trazada es más amplia, con deslizamiento controlado; en asfalto, igual que circuito. En nieve o hielo, todo más suave, mira lejos, usa el motor para frenar y no frenes con el coche girando. Las notas del copiloto marcan grado de curva, distancia y peligros; se cree en ellas aunque la curva parezca más abierta de lo anunciado. En un tramo no hay vuelta de reconocimiento: se prefiere pasar segundo en un tramo conocido que arriesgarse y perder un neumático. Las suspensiones de rally son largas y blandas: se pueden pisar baches y saltos; en el aterrizaje, gas y freno suaves. Calibra la velocidad en cresta ciega y en saltos: aterrizar con el volante girado es lo que hace volcar.`,
  },
  {
    id: 'otros',
    when: /drift|karting|kart|f1|formula|monoplaza|camion|turismo|tcr|dtm|gt3|prototipo|lmp|hypercar|indycar|historico|clasico|rallycross|trofeo|porsche|ferrari|bmw|mercedes|mclaren|audi|lamborghini/,
    text: `POR TIPO DE COCHE. Monoplaza (F1, F2, F3, Indy): la aerodinámica manda, así que se frena fuerte al principio mientras aún hay carga y se suelta según se pierde velocidad; la rueda descubierta hace que bordear bordillos o salir de pista sea muy caro. GT3: es un coche pesado con ABS y TC de serie: se frena fuerte y recto, se gira con trail braking suave y se acelera progresivamente; la goma se cuida en las curvas lentas, no en las rápidas. Prototipos y Hypercar: mucha carga aerodinámica y gran tracción con híbrido; se pierde más tiempo en curvas rápidas con errores que en las lentas. Turismos TCR: tracción delantera, se usa el freno para rotar, se entra con más velocidad y se acelera muy pronto; levantar para girar es una técnica válida. DTM: propulsión trasera y mucha carga aerodinámica, se lleva como un GT muy rápido. Porsche 911 (motor trasero): se frena recto, se carga el morro con el freno y se gira soltando progresivamente, el gas pronto a la salida da tracción, pero levantar en curva rápida descarga el eje trasero y hace sobrevirar. Coches de calle con semislick: más peso y más balanceo, se pierde agarre antes de lo que se espera, las frenadas son largas. Histórico: neumático diagonal, poco agarre, frenos cortos y la carga aerodinámica casi inexistente: ritmos suaves y vueltas largas. Drift: ángulo con el gas, se modula con el volante y el freno de mano. Karting: sin diferencial ni suspensión, la rueda trasera interior tiene que levantarse para que gire; se frena fuerte y corto, y se cuida la velocidad de paso.`,
  },
  {
    id: 'radio',
    when: /radio|box|ahorr|lift|coast|rodar|caution|precaucion|cresta|crest|cortes|corta|tidy|maybe|copiloto|notas|bandera|amarilla|safety|full course|cambio de piloto|stay out|boxes|plan b|opuest/,
    text: `LENGUAJE DE RADIO, DE LOS MUNDOS DE LA F1, EL RESISTENCIA, LOS ÓVALOS Y EL RALLY. Las órdenes son cortas, con un dato y una sola cosa que hacer, y se repiten las críticas para que no haya dudas. «Box, box» es la orden de entrar a boxes: se dice «box» y no «pit» porque se entiende mejor por radio, y se repite por si falla una palabra; viene del alemán Boxenstopp. «Box opuesto» (opposite) es hacer lo contrario que el coche de delante, por estrategia. «Lift and coast» o levantar y rodar es soltar el gas antes de lo normal en una frenada fuerte, sobre todo al final de una recta larga, y dejar rodar el coche: sirve para ahorrar combustible, cuidar los neumáticos o enfriar los frenos. «Fuel save» es ir en modo ahorro: menos gas, motor en mapa pobre y levantar antes. «Plan B» es cambiar la estrategia prevista. En resistencia, la parada es completa cuando incluye combustible, neumáticos y cambio de piloto; con una bandera amarilla en toda la pista (full course yellow) todos reducen y entran, y la parada sale más barata; el ingeniero avisa por radio con el dato y la vuelta. En óvalos y en carreras con spotter, el spotter ve lo que el piloto no ve: «coche a la izquierda» o «a la derecha» avisa de un coche en el ángulo muerto; «libre» o «clear» dice que ya se puede mover; «tres en paralelo» avisa de que hay tres coches a la vez; «coche rápido detrás» avisa de que viene uno más rápido y puede adelantar o doblar. Los pilotos informan del equilibrio con dos palabras: «tight» es que el coche subvira (el eje delantero pierde agarre) y «loose» es que sobrevira (el trasero se va). En rally, el copiloto canta las notas con el grado de la curva (del 1 al 6, de la más cerrada a la más abierta, y no son marchas), «plano» o flat si se pasa a fondo, «precaución» si hay peligro (doble o triple, más grave), «no cortes» si el interior esconde un obstáculo, «corta» si es seguro pegarse al interior, «cresta» o «sobre cresta» si hay una subida que tapa la salida de la curva, «limpio» o tidy si hay que ir centrado y sin abrirse, y «quizá» (maybe) si la decisión es del piloto.`,
  },
  {
    id: 'glosario',
    when: /que (es|significa|quiere decir)|significa|que quiere decir|define|explica/,
    text: `GLOSARIO. Apex o vértice: punto de la curva más cercano al interior. Turn-in: el momento de iniciar el giro. Trail braking: soltar el freno progresivamente mientras se gira. Lift and coast: levantar antes de la frenada para ahorrar combustible o frenos. Rotación: que el coche gire hacia el vértice. Understeer o subviraje: el coche no gira lo que pides. Oversteer o sobreviraje: el eje trasero se va. Snap: sobreviraje de golpe. Dirty air: aire turbulento del coche de delante, que quita carga aerodinámica. Rebufo (slipstream): la bolsa de aire detrás de otro coche. Stint: tramo entre paradas. Degradación (deg): pérdida de agarre de la goma por vuelta. Marbles: restos de goma fuera de la trazada. Flat spot: zona plana de una rueda que se bloqueó. Delta: diferencia de tiempo con la referencia. Sector: un tercio de la vuelta. Pole: primera posición de la parrilla. Out lap e in lap: vuelta de salida y de entrada de boxes. Box box box: orden de entrar a boxes. Track limits: límites de pista; pisar fuera con las cuatro ruedas puede dar sanción. Drive through: sanción de pasar por boxes sin parar; stop and go: parar en boxes. Park ferme: parque cerrado, donde no se puede cambiar el coche. Aero: la aerodinámica. Setup: puesta a punto. FFB: force feedback, la fuerza en el volante.`,
  },
]

type Track = [RegExp, string]
const TRACKS: Track[] = [
  [/brands/, 'Brands Hatch: Paddock Hill Bend baja de forma acusada y el coche se carga abajo, la frenada es en bajada; Druids es una horquilla cuesta arriba que se frena fuerte, con la salida hacia abajo; Graham Hill Bend, larga a derechas en bajada; Surtees y Clearways, rápidas con salida que cuenta. Circuito corto, muy de ritmo y de tracción.'],
  [/\bspa\b|francorchamps/, 'Spa-Francorchamps: La Source es una horquilla; Eau Rouge y Raidillon se pasan a fondo con carga alta y confianza, si dudas pierdes en toda la recta de Kemmel; Les Combes, Pouhon (doble izquierda rápida), Fagnes, Stavelot, Blanchimont (casi a fondo) y la Bus Stop como última curva. El tiempo puede cambiar en un sector y no en otro.'],
  [/monza/, 'Monza: poca carga aerodinámica, rectas largas y rebufo clave. Frenadas fuertes en la primera chicane (Rettifilo), Curva Grande a fondo, chicane della Roggia, las dos Lesmo, Ascari (tres cambios de dirección, importa la salida) y la Parabolica (Alboreto), larga y que da a la recta de meta, donde se gana más con la salida. Cuidado con los bordillos altos en chicanes.'],
  [/nurburgring|nordschleife|nuerburg|nurburg/, 'Nürburgring: el GP tiene la Arena (Mercedes), Schumacher S, la chicane de Veedol y el Dunlop Kehre; la Nordschleife dura 20,8 km y se aprende por secciones: Hatzenbach, Flugplatz, Schwedenkreuz, Aremberg, Fuchsröhre, Adenauer Forst, Karussell (peraltada), Pflanzgarten, Schwalbenschwanz y la Döttinger Höhe. En la Nordschleife los saltos descargan el coche: no frenar ni girar en el aire.'],
  [/suzuka/, 'Suzuka: circuito en ocho. Eses de la primera parte con cambios de dirección que piden ritmo, Degner 1 y 2, horquilla, Spoon (curva doble que da a una recta larga: lo importante es la salida), 130R rápida y la chicane Casio Triangle. Se gira a derechas y a izquierdas por igual.'],
  [/silverstone/, 'Silverstone: Abbey, Farm, Village, The Loop y Aintree, recta Wellington, Brooklands y Luffield, Woodcote, Copse (rápida), Maggotts–Becketts–Chapel (cambios de dirección rápidos, la velocidad de entrada manda), recta Hangar, Stowe, Vale y Club. Mucho viento y curvas rápidas con aerodinámica.'],
  [/barcelona|catalunya|montmelo/, 'Barcelona-Catalunya: curvas rápidas con carga aerodinámica; la 3 (Renault) y la 9 (Campsa) cargan mucho las ruedas delanteras izquierdas, muy exigentes con la goma. La última chicane y la curva 1 dan a la recta de meta: la salida de la última curva vale más.'],
  [/\bricard\b/, 'Paul Ricard: recta Mistral larga con chicane en medio (Mistral), Signes rápida a fondo, curvas de Beausset y Chicane Sud y Nord; las franjas de colores de las escapatorias son rugosas: frenan mucho el coche y se comen la goma.'],
  [/imola|enzo e dino/, 'Imola: circuito a izquierdas, estrecho y con bordillos altos; Tamburello (chicane hoy), Villeneuve, Tosa (horquilla con frenada fuerte), Piratella, Acque Minerali (bajada y subida), Variante Alta, Rivazza 1 y 2. Poco margen de error y casi sin adelantamientos fuera de Tosa y Rivazza.'],
  [/zandvoort/, 'Zandvoort: Tarzan (la gran frenada), Hugenholtz peraltada, Scheivlak, Marlboro, Arie Luyendyk y la última curva peraltada. Pista estrecha y en dunas con viento; en las curvas peraltadas se puede llevar mucho gas.'],
  [/bathurst|panorama/, 'Mount Panorama (Bathurst): 6,2 km con muros. Hell Corner, Mountain Straight, The Cutting, Reid Park, McPhillamy Park, Skyline, The Esses, The Dipper, Forrest\'s Elbow, Conrod Straight, The Chase y Murray\'s Corner. En la cima la pista es estrecha y no hay margen de error; la recta Conrod es larga y se frena en The Chase. El agarre baja con los cambios de asfalto.'],
  [/laguna/, 'Laguna Seca: Andretti Hairpin, la 5, recta Rahal, Corkscrew (curva ciega en bajada con la caída más larga) y la Rainey Curve. El Corkscrew se aprende con referencia al poste, y una mala entrada arruina la salida en bajada.'],
  [/road america/, 'Road America: circuito largo, rápido y con rectas largas; Carousel, Kink, Canada Corner, Hurry Downs, Moraine Sweep. Se gana por la salida de curvas que dan a rectas largas y por la eficiencia de ala baja.'],
  [/interlagos|jose carlos pace/, 'Interlagos: sentido antihorario con cambios de nivel. S do Senna (frenada fuerte y chicane), Curva do Sol, Reta Oposta, Descida do Lago, Ferradura, Laranjinha, Pinheirinho, Bico de Pato, Mergulho y Junção. A altitud, así que el motor pierde potencia, y la lluvia llega rápido.'],
  [/red bull ring|spielberg|a1 ring/, 'Red Bull Ring: circuito corto con tres grandes frenadas (la 1, la 3 y la 4) y rectas cuesta arriba que premian la tracción de salida. Bordillos altos en algunas curvas; se pierde la vuelta si se pisan los límites.'],
  [/hungaroring/, 'Hungaroring: estrecho y retorcido, con curvas sucesivas de velocidad media y mucha suciedad fuera de la trazada. La curva 1 es de frenada fuerte, adelantar es difícil y se gana por la tracción en la salida de las curvas lentas.'],
  [/le mans|sarthe/, 'Le Mans: dos rectas largas con chicanes (Hunaudières), Dunlop, Tertre Rouge, frenada de Mulsanne, Indianapolis, Arnage, curvas Porsche y Ford. Se corre de noche y en tráfico; se gana con la eficiencia de ala baja y cuidando la goma.'],
  [/daytona/, 'Daytona: el óvalo peraltado de 2,5 millas y el «roval» con la chicane del infield; se corre en grupo y con rebufo; el infield premia la tracción y la salida hacia el peralte.'],
  [/sebring/, 'Sebring: asfalto y hormigón con muchos baches; la Hairpin, Sunset Bend y la curva 17. La suspensión debe aguantar los baches, y es duro para el cuerpo y los coches.'],
  [/mugello/, 'Mugello: rápido y fluido, con Arrabbiata 1 y 2 a gran velocidad, curvas Materassi y Biondetti, y una gran recta de meta. Exigente con los neumáticos delanteros izquierdos.'],
  [/fuji/, 'Fuji: larguísima recta de meta, Dunlop, 300R rápida, Coca-Cola, y un último sector lento y en subida que da a la recta: ahí manda la tracción. La eficiencia en recta y la frenada de la 1 son clave.'],
  [/portimao|algarve/, 'Portimão: sube y baja constante con curvas ciegas; Parabólica de la última curva (larga, a fondo) y la curva 1, rápida y en bajada. El hormigón de las zonas de escape y la tierra pueden sorprender.'],
  [/watkins/, 'Watkins Glen: rápido, con los Esses, la Boot y el Inner Loop. Una pista fluida donde el ritmo y la confianza en curvas rápidas dan el tiempo.'],
  [/\bcota\b|americas|austin/, 'Circuit of the Americas: curva 1 en una horquilla cuesta arriba muy ancha, los Esses de la primera parte (cambios rápidos), la recta trasera con la horquilla de la curva 11 y el estadio. Se gana con la salida de las dos horquillas.'],
  [/misano/, 'Misano: circuito corto y técnico con curvas lentas y medias; Curvone rápida y Carro, Tramonto. Se pierde por la tracción en las salidas.'],
  [/donington/, 'Donington Park: Craner Curves rápidas y en descenso, Old Hairpin, Melbourne Hairpin y Goddards. El desnivel carga el coche; mucha frenada en curva lenta.'],
  [/oulton/, 'Oulton Park: Lodge, Cascades, Island y Shell Oils; pista estrecha con muchas subidas y bajadas y poco margen en las zonas de escape.'],
  [/zolder/, 'Zolder: Terlamenbocht, Sacramento, Lucien Bianchi y la chicane final; curvas lentas y bordillos que pasan factura. Premia la tracción.'],
  [/kyalami/, 'Kyalami: curvas rápidas y de altura, el Crowthorne y la Jukskei; la altitud reduce la potencia del motor. Importante el equilibrio entre carga y recta.'],
  [/okayama|ti circuit/, 'Okayama: circuito corto, técnico y de baja carga, con la Attwood y la Hairpin; premia la tracción y el ritmo constante.'],
  [/bahrein|bahrain|sakhir/, 'Bahréin: grandes frenadas y salidas lentas, así que manda la tracción y sufren las ruedas de atrás. La curva 1 es la mejor para adelantar; en la 10 se frena girando a izquierdas en bajada y es fácil bloquear la delantera de dentro. La arena quita agarre fuera de la trazada.'],
  [/lusail|losail|qatar/, 'Lusail: rápido y fluido, casi todo de media y alta velocidad, con una sola recta larga. Castiga las ruedas de la izquierda por las curvas a derechas encadenadas. Se gana con ritmo y manos suaves; adelantar, sobre todo en la 1.'],
  [/hockenheim/, 'Hockenheim: Nordkurve, la larga Parabolika a fondo hasta la horquilla (Spitzkehre), que es el gran sitio para adelantar, y el estadio (Motodrom), lento y técnico, con la Sachskurve peraltada y la Südkurve, que da a meta.'],
  [/monaco|montecarlo|monte carlo/, 'Mónaco: entre muros y lento. Sainte Dévote, la subida a Casino, Mirabeau, la horquilla, el túnel, la chicane del puerto, Tabac, la Piscina, Rascasse y Noghès. Se acerca uno al muro poco a poco: la clasificación lo es casi todo y no hay sitio para adelantar.'],
  [/estoril/, 'Estoril: recta de meta larga con gran frenada en la 1, una chicane muy lenta a mitad de vuelta y la Parabólica final, larga a derechas, que da a la recta: esa salida es la que más vale.'],
  [/jerez/, 'Jerez: técnico y con poca recta. La gran frenada es Dry Sack, al final de la recta de atrás; las curvas rápidas a derechas del último sector piden confianza, y la última, una horquilla a izquierdas, da a meta.'],
  [/road atlanta/, 'Road Atlanta: subida en la 1, las Esses en bajada, la 7 lenta que da a la larga recta de atrás (la salida que más vale), la frenada de 10A y la última curva, ciega bajo el puente y rápida en bajada, con el muro cerca.'],
  [/vallelunga/, 'Vallelunga: la Curva Grande y el Curvone rápidos, Cimini, la frenada de Campagnano, el Tornantino muy lento y la Curva Roma, larga, que da a meta. Mezcla velocidad y mucha tracción.'],
  [/snetterton/, 'Snetterton: Riches rápida, la horquilla de Montreal, Agostini, la recta Bentley con la frenada de Brundle y Nelson, Bomb Hole, la larguísima Coram y el frenazo en apoyo de Murrays, que da a meta.'],
  [/virginia|\bvir\b/, 'VIR: la horquilla de la 1, las Climbing Esses a fondo en subida, Oak Tree (la salida que manda, porque da a la recta de atrás), y Roller Coaster y Hog Pen en bajada hasta meta.'],
  [/lime rock/, 'Lime Rock: muy corto y sin apenas frenadas. Big Bend al final de la recta, la subida de Uphill, West Bend y el Downhill, rápida y en bajada, que da a la recta: es la más importante de la vuelta.'],
  [/aragon|motorland/, 'MotorLand Aragón: subidas y bajadas, el Sacacorchos en bajada, la recta de atrás muy larga con la frenada fuerte del final y la última curva, larga a izquierdas, que da a meta.'],
  [/ricardo tormo|cheste|valencia/, 'Valencia (Ricardo Tormo): corto, estrecho y a izquierdas, con recta de meta larga y frenada en la 1. La 13 es larguísima y en bajada antes de la última, lenta. Las gomas del lado derecho trabajan mucho.'],
  [/montreal|gilles villeneuve/, 'Montreal: rectas cortadas por chicanes, una horquilla y la chicane final junto al Muro de los Campeones. Frenos, tracción y pianos: poca ala y confianza al pisarlos.'],
  [/baku|azerbai/, 'Bakú: una recta de más de dos kilómetros con rebufo y una zona del castillo estrechísima. La frenada de la 1 es el sitio para pasar. La goma y los frenos se enfrían en la recta.'],
  [/shanghai/, 'Shanghái: la 1 y la 2 se cierran como un caracol, así que entra con paciencia; la 13, larga y peraltada, da a la recta de atrás, y al final está la gran frenada de la 14. Castiga la rueda delantera izquierda.'],
  [/sepang/, 'Sepang: dos rectas largas unidas por una horquilla, curvas rápidas a mitad de vuelta y mucho calor y humedad. La salida de la penúltima recta y la última horquilla valen doble. La lluvia llega de golpe.'],
  [/magny/, 'Magny-Cours: la Estoril, larguísima a derechas, da a la recta de la horquilla Adelaide, el mejor sitio para adelantar. Chicanes rápidas y asfalto muy liso.'],
  [/thruxton/, 'Thruxton: el circuito más rápido de Gran Bretaña, casi todo a fondo menos el Complex y la chicane Club. Church es ciega y rapidísima. Asfalto áspero: calienta mucho las ruedas de la izquierda.'],
]

/** Los temas que vienen a cuento de lo que se pregunta, del coche y del circuito, hasta un tope de texto. */
export function knowledgeFor(question: string, also = '', limit = 3200): string {
  const q = plain(question)
  const topic = plain(also)
  const picked: string[] = facts(question).slice(0, 2).map((f) => f.text)
  for (const t of TOPICS) if (t.when.test(q)) picked.push(t.text)
  for (const [re, text] of TRACKS) if (re.test(q) || re.test(topic)) picked.unshift(text)
  const out: string[] = []
  let size = 0
  for (const p of picked) {
    if (size + p.length > limit && out.length) break
    out.push(p)
    size += p.length
  }
  return out.length ? `Conocimiento de apoyo para esta pregunta:\n${out.join('\n')}` : ''
}

const STOP = new Set('explica explicame hablame cuentame ensename dame dime para como cual cuales cuando donde porque pero sobre entre desde hasta esta este esto esos esas ellos tiene tienen tengo puede puedo quiero dime dame hace hago hacer hacen mejor vuelta vueltas coche tiempo pista circuito debo deberia explica explicame hablame cuentame significa quiere decir sirve mucho poco bien haces consejo toma tomo tomar evito evitar gestiono gestionar ajusto ajustar ajusta buena bueno mejoro llevar sale falta salta conduce conduzco'.split(' '))
const SHORT = new Set(['box', 'pit', 'drs', 'ers', 'abs', 'psi', 'rpm', 'tc', 'gas', 'ala', 'toe', '911', 'gt3', 'fov', 'ffb', 'lsd', 'f1', 'bop']) // palabras cortas que sí son términos de carreras
const stems = (s: string) => [...new Set(plain(s).split(/[^a-z0-9ñ]+/).filter((w) => (w.length >= 4 || SHORT.has(w)) && !STOP.has(w)).map((w) => (w.length > 4 ? w.replace(/s$/, '') : w).slice(0, 5)))]

const page = (keys: string, text: string, src?: SourceId) => ({ text, src, keys: new Set(stems(keys)), all: new Set(stems(`${keys} ${text}`)) })
const BOOK = [...FACTS.map(([keys, text]) => page(keys, text)), ...TECHNICAL.map(([keys, text, src]) => page(keys, text, src))]
/** Se piden cifras, fórmulas o el detalle: antes el libro técnico que la explicación llana. */
export const DEEP = /\b(tecnic\w*|formulas?|ecuacion\w*|cifras?|numeros|detall\w*|cientific\w*|fisica|norma|reglas?|reglamento)\b|a fondo|en detalle/

// de dónde sale una respuesta, por su texto: así quien contesta no tiene que saber de fuentes
const SOURCES = new Map<string, SourceId>([
  ...TECHNICAL.map(([, text, src]) => [text, src] as const),
  ...CATEGORIES.flatMap((c) => Object.entries(c.text).filter(([k]) => k === 'car' || k === 'rules').map(([k, text]) => [text, (k === 'rules' && c.rulesSrc) || c.src] as const)),
])
export const sourceOf = (text: string): Source | undefined => {
  const id = SOURCES.get(text)
  return id && SRC[id]
}
/** Lo que pesa una palabra: la que sale en pocas respuestas dice más de qué va la pregunta. */
const weight = new Map<string, number>()
for (const { all } of BOOK) for (const w of all) weight.set(w, (weight.get(w) ?? 0) + 1)
for (const [w, n] of weight) weight.set(w, Math.log(1 + BOOK.length / n))
const UNKNOWN = Math.log(1 + BOOK.length)

/** Las respuestas del libro que van de lo que se pregunta, de la que más encaja a la que menos. `fit`: qué parte de la pregunta cubre, de 0 a 1. */
function facts(question: string): { text: string; fit: number; src?: SourceId }[] {
  const deep = DEEP.test(plain(question))
  const asked = stems(plain(question).replace(new RegExp(DEEP, 'g'), ' '))
  const total = asked.reduce((s, w) => s + (weight.get(w) ?? UNKNOWN), 0)
  if (!total) return []
  return BOOK.map(({ text, src, keys, all }) => {
    const named = asked.filter((w) => keys.has(w)), order = [...keys]
    const fit = named.length ? asked.reduce((s, w) => s + (keys.has(w) ? 1 : all.has(w) ? 0.4 : 0) * (weight.get(w) ?? 0), 0) / total : 0
    return { text, src, fit, first: Math.min(...named.map((w) => order.indexOf(w))) }
  })
    .filter((x) => x.fit >= 0.45)
    .sort((a, b) => (deep ? Number(!!b.src) - Number(!!a.src) : 0) || b.fit - a.fit || a.first - b.first)
}

/** Una pregunta de saber (qué es, cómo se hace, por qué pasa), no de cómo vas ahora: esas las contestan tus datos. */
const TEACH = /^(y |oye |a ver )?(que (es|son|significa|quiere decir|diferencia|hace|hacen)|como (se|puedo|hago|debo|deberia|tengo que|conduzco|freno|adelanto|defiendo|cuido|ahorro|entreno|aprendo|evito|calient|funciona|leo|ajusto|regulo|mejoro|gestiono|patina|clasifico)|para que|por ?que (se|es|hay|no se)|explica|hablame|cuentame|ensename|consejo|dame (un )?(consejo|truco)|cuando (suelto|piso|freno|giro|acelero|se|debo|hay|tengo que|doy|conviene)|donde (miro|debo|tengo que|se)|que hago (si|cuando|para)|que \w+ (debo|tengo que|hay que|deberia) (llevar|poner|usar|montar))/
const MINE = /\bcurva \d|\b(ahora|ultima vuelta|esta vuelta|me queda|llevo|he hecho|he perdido)\b|(tengo que|debo|hay que) (parar|entrar|repostar|cambiar)\b/
/** La respuesta del libro a una pregunta de saber, solo si está claro cuál es. */
export function teach(question: string): string | undefined {
  const q = plain(question).replace(/[¿?¡!.,]/g, '').trim()
  if (!TEACH.test(q) || MINE.test(q)) return undefined
  const [best] = facts(q)
  return best && best.fit >= 0.6 ? best.text : undefined
}

/** Pide el detalle de lo que se acaba de explicar. */
export const MORE = /^(y )?(mas (a fondo|tecnico|detalle|detalles)|(explicamelo|cuentamelo|dimelo) (mas )?(a fondo|tecnico|en detalle)|dame (los|mas) (numeros|datos|detalles)|(y )?la formula|profundiza)/
/** Lo mismo, contado con cifras: la entrada técnica que más encaja con lo último que se preguntó. */
export const deeper = (question: string, said?: string): string | undefined => facts(`${question} tecnico`).find((f) => f.src && f.text !== said)?.text

/** Respuesta sin IA: el texto del circuito si se pregunta por él, la respuesta del libro que más encaja o las frases del conocimiento que más palabras comparten con la pregunta. */
export function lookup(question: string, also = ''): string | undefined {
  const q = plain(question)
  const topic = plain(also)
  const track = TRACKS.find(([re]) => re.test(q)) ?? (/circuito|pista|trazado|donde (estoy|corro)/.test(q) && !/nuev|aprend/.test(q) ? TRACKS.find(([re]) => re.test(topic)) : undefined)
  if (track) return track[1]
  const [best] = facts(question)
  if (best) return best.text
  const asked = stems(question)
  if (!asked.length) return undefined
  const sentences = TOPICS.filter((t) => t.when.test(q)).flatMap((t) => t.text.split(/(?<=[.!?])\s+/).map((s) => ({ s, hit: stems(s).filter((w) => asked.includes(w)).length })))
  const top = sentences.filter((x) => x.hit >= 1).sort((a, b) => b.hit - a.hit).slice(0, 2)
  if (!top.length) return undefined
  return sentences.filter((x) => top.includes(x)).map((x) => x.s).join(' ').slice(0, 480)
}
