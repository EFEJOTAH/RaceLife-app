// La guía de cada error: cómo se reconoce en las gráficas, qué ejercicio lo corrige y qué se nota cuando sale bien.
// Cada tipo de error tiene la suya: si se añade uno a FaultType y no aquí, no compila.
import { carOf } from '../ai/garage'
import type { CarClass } from '../telemetry/carClass'
import type { FaultType } from './causes'

export interface Guide {
  /** cómo se ve en las gráficas */
  see: string
  /** qué practicar, con vueltas y medidas */
  drill: string
  /** qué se nota al volante cuando sale */
  feel: string
}

const GUIDE: Record<Exclude<FaultType, `más lento en ${string}`>, Guide> = {
  'frenada tardía que no compensa': {
    see: 'Tu línea de velocidad cae más tarde que la de referencia, pero la cruza y se queda por debajo en el vértice y en la salida.',
    drill: 'Cinco vueltas frenando 10 m antes y pensando solo en dónde sueltas el freno, no en dónde lo pisas. Mira la velocidad de vértice: si sube, adelanta el punto 2 m por vuelta y para en cuanto vuelva a bajar.',
    feel: 'Llegas al vértice sin prisa y puedes elegir cuándo dar gas.',
  },
  'frenada demasiado pronto': {
    see: 'Tu velocidad se separa hacia abajo antes que la otra, y el gas cae a cero metros antes.',
    drill: 'Elige algo fijo al lado de la pista donde frenas ahora. Retrasa la frenada unos 3 m cada dos vueltas, con la misma fuerza de pedal. Cuando el vértice baje 2 km/h, vuelve al punto anterior: ese es el tuyo.',
    feel: 'Frenas con un poco de respeto, y aun así el coche llega al giro a la velocidad de siempre.',
  },
  'frenada tímida': {
    see: 'La línea del freno sube menos que la de referencia y dura más metros.',
    drill: 'En una recta sin nadie, frena cada vez más fuerte hasta que salte el ABS o amague con bloquear: ahí está el tope. Después da cinco vueltas buscando ese pisotón solo en la frenada más larga del circuito.',
    feel: 'El cinturón aprieta al principio de la frenada y no al final.',
  },
  'freno que tarda en apretar': {
    see: 'La línea del freno sube en cuesta, como una rampa, en vez de levantarse casi vertical.',
    drill: 'Cuatro vueltas contando «ya» al tocar el pedal: antes de acabar la palabra tienes que estar en tu máximo. Rápido pero sin golpe. Si el pedal cede poco o mucho, ajusta su dureza en el simulador.',
    feel: 'El morro baja de una vez y se queda abajo, sin segundo tirón.',
  },
  'rueda bloqueada': {
    see: 'En el canal de las ruedas hay un pico hacia abajo durante la frenada, casi siempre al final, cuando ya vas más despacio.',
    drill: 'Tres vueltas soltando el freno en cuanto empiece a bajar la velocidad, como si el pedal subiera solo. Si aún bloquea, baja un 5 % la fuerza máxima; si solo bloquea un eje, mueve el reparto un punto.',
    feel: 'El volante no se queda blando en mitad de la frenada y el coche sigue girando.',
  },
  'freno soltado de golpe': {
    see: 'El freno cae en vertical a cero antes de que el volante empiece a girar.',
    drill: 'Imagina una cuerda del volante al pedal: por cada poco de volante que metes, sueltas un poco de freno. Hazlo a tres cuartos de ritmo en una curva lenta hasta que las dos líneas se crucen en la gráfica.',
    feel: 'El morro entra sin pedir más volante y no notas el momento en que dejas de frenar.',
  },
  'tramo sin pedales': {
    see: 'Entre la línea del freno y la del gas queda un hueco en el que las dos están a cero.',
    drill: 'Cinco vueltas sin permitirte ese hueco: o arrastras un hilo de freno hasta más adentro, o entras más rápido y das un hilo de gas. Mira cuál de las dos sube tu velocidad de salida.',
    feel: 'El coche siempre está apoyado en algo; no hay un momento de espera.',
  },
  'entrada pasada de velocidad': {
    see: 'Entras por encima de la referencia y, unos metros después, tu línea la cruza hacia abajo y sale más baja.',
    drill: 'Baja la entrada 5 km/h durante tres vueltas y apunta la velocidad de salida. Después súbela de 2 en 2: la buena es la última con la que la salida no bajó.',
    feel: 'Giras una sola vez y el coche va donde miras, sin tener que esperarlo.',
  },
  'entrada poco abierta': {
    see: 'En el mapa tu trazada va pegada al interior antes de girar.',
    drill: 'Tres vueltas despacio buscando que las ruedas de fuera rocen el borde antes de frenar. Después sube el ritmo sin perder ese borde.',
    feel: 'La curva parece más abierta de lo que creías.',
  },
  'velocidad mínima demasiado pronto': {
    see: 'El valle de tu velocidad llega antes que el de la referencia, y después va plano hasta el vértice.',
    drill: 'Elige una curva y suelta un poco antes la parte fuerte de la frenada, pero no el final: guarda un hilo de freno hasta casi el vértice. Compara dónde queda el valle en cada vuelta.',
    feel: 'El coche sigue girando mientras frenas, en vez de quedarse esperando en mitad de la curva.',
  },
  'velocidad mínima demasiado tarde': {
    see: 'El valle de tu velocidad queda pasado el vértice, y el gas empieza ya en la salida.',
    drill: 'Entra 3 km/h más despacio y fíjate solo en que, al pasar por el piano de dentro, ya no pierdas velocidad. Cuando salga tres veces seguidas, recupera la entrada poco a poco.',
    feel: 'En el vértice el coche ya empuja en vez de seguir cayendo.',
  },
  'vértice demasiado prudente': {
    see: 'El valle de tu velocidad es más bajo que el de la referencia, con la misma entrada.',
    drill: 'Mantén igual el punto de frenada y suelta el freno un poco antes, para pasar 2 km/h más rápido cada vuelta. Para cuando el coche se abra medio metro: ahí está el límite de hoy.',
    feel: 'Los neumáticos empiezan a sonar y el coche se apoya sin irse.',
  },
  'lejos del vértice': {
    see: 'En el mapa tu línea pasa separada del interior.',
    drill: 'Durante cinco vueltas mira al piano de dentro antes de mover el volante, y a la salida antes de llegar a él. Los ojos van siempre una referencia por delante del coche.',
    feel: 'Notas el piano bajo la rueda de dentro.',
  },
  subviraje: {
    see: 'El volante sigue subiendo y la fuerza lateral ya no: giras más y el coche no.',
    drill: 'Cuando notes que el morro no entra, abre un poco el volante en vez de cerrarlo más. Hazlo tres veces en la misma curva y mira si la velocidad de vértice sube.',
    feel: 'El volante pesa en la mano; si se queda ligero, te has vuelto a pasar.',
  },
  sobreviraje: {
    see: 'El volante baja o cruza al otro lado con el coche aún en plena curva.',
    drill: 'Mantén un hilo de gas constante desde el vértice y no levantes de golpe. En una curva lenta y con escape, provócalo despacio unas cuantas veces para aprender a pararlo pronto.',
    feel: 'La cola se mueve un poco y se queda ahí, sin sorprenderte.',
  },
  'marcha larga': {
    see: 'En el vértice las revoluciones caen más que en la referencia, y la velocidad sube despacio al salir.',
    drill: 'Prueba la curva tres vueltas con cada marcha y quédate con la que dé más velocidad 100 m después de la salida, no con la que suene mejor.',
    feel: 'El motor responde nada más tocar el gas.',
  },
  'marcha corta': {
    see: 'Las revoluciones van altas en el vértice y hay un cambio de marcha justo al salir.',
    drill: 'Tres vueltas con una marcha más, dejando correr el coche. Compara la velocidad 100 m después de la salida.',
    feel: 'El gas es más fácil de medir y no tienes que cambiar con el volante girado.',
  },
  'gas demasiado pronto': {
    see: 'Tu gas sube antes que el de la referencia, pero se queda a medias o baja, y la velocidad de salida es menor.',
    drill: 'Regla de cinco vueltas: si das gas, no puedes levantarlo. Obliga a esperar hasta que el coche apunte fuera. Mira que la línea del gas sea una sola subida.',
    feel: 'Esperas un instante más y luego el pie baja sin miedo.',
  },
  'gas a fondo tarde': {
    see: 'Tu línea del gas llega arriba metros después que la otra, y la diferencia de tiempo crece durante toda la recta.',
    drill: 'Apunta a qué distancia del vértice vas a fondo y recorta 5 m por vuelta. Para conseguirlo, abre el volante antes: el gas y el volante van al revés, uno sube mientras el otro baja.',
    feel: 'Llegas al borde de fuera ya a fondo, no después.',
  },
  'rueda que patina': {
    see: 'En el canal de las ruedas hay un pico hacia arriba al dar gas, y las revoluciones suben sin que suba la velocidad.',
    drill: 'Cuatro vueltas dando el gas en dos tiempos: primero un tercio, y el resto cuando el volante esté casi recto. Si aún patina, prueba con una marcha más o un punto más de control de tracción.',
    feel: 'El coche empuja desde atrás en vez de chillar.',
  },
  'gas a trompicones': {
    see: 'La línea del gas hace dientes en la salida.',
    drill: 'Retrasa el primer toque de gas 5 m y súbelo de una sola vez. Un solo movimiento limpio aunque sea más lento: después ya lo adelantarás.',
    feel: 'El coche no cabecea al salir.',
  },
  'correcciones de volante': {
    see: 'La línea del volante hace dientes después del vértice.',
    drill: 'Baja el ritmo un poco y haz la curva con un solo giro y una sola apertura. Agarra el volante sin apretar: las manos tensas corrigen de más.',
    feel: 'Las manos se mueven despacio y el coche no te pide nada.',
  },
  'salida sin usar toda la pista': {
    see: 'En el mapa tu línea no llega al borde de fuera.',
    drill: 'Tres vueltas dejando que el coche se vaya solo hasta el borde. Si llegas al borde sin querer, vas bien; si te sobra pista, puedes dar gas antes.',
    feel: 'El volante se endereza solo.',
  },
  'fuera de la pista': {
    see: 'Tu trazada sale de la referencia y la velocidad cae de golpe justo después.',
    drill: 'Cinco vueltas con un 95 % de ritmo sin pisar fuera ni una vez. Solo cuando salgan las cinco, vuelve a apretar en esa curva.',
    feel: 'Te sobra un palmo de pista en la salida.',
  },
  'salida lenta': {
    see: 'Tu velocidad sube después que la otra y las dos líneas van paralelas toda la recta: la tuya, por debajo.',
    drill: 'Durante cinco vueltas olvida la entrada: frena antes, pasa el vértice algo más tarde y busca solo la velocidad más alta en un punto fijo de la salida.',
    feel: 'Entras tranquilo y sales lanzado.',
  },
  'gas levantado en la recta': {
    see: 'La línea del gas baja antes de que empiece el freno, y la velocidad se redondea en lugar de cortar en pico.',
    drill: 'Busca una referencia fija para frenar y no quites el pie hasta verla pasar. Del gas al freno, en un solo gesto.',
    feel: 'El paso de acelerar a frenar es un corte, no una espera.',
  },
  'arrastras la salida': {
    see: 'Las dos líneas de velocidad van paralelas por la recta, con la tuya más baja desde el principio.',
    drill: 'El trabajo está en la curva de antes. Cinco vueltas mirando solo la velocidad al empezar la recta.',
    feel: 'Llegas al final de la recta antes de lo que esperas.',
  },
  'cambias demasiado pronto': {
    see: 'Las revoluciones caen antes que en la referencia, y la velocidad sube menos después de cada cambio.',
    drill: 'Dos vueltas cambiando 300 vueltas de motor más arriba y compara la velocidad al final de la misma recta.',
    feel: 'La marcha siguiente entra ya empujando.',
  },
  'cambias demasiado tarde': {
    see: 'Las revoluciones se quedan planas arriba antes de cambiar.',
    drill: 'Cambia con la primera luz en vez de con la última durante dos vueltas y compara la velocidad al final de la recta.',
    feel: 'El empuje no se corta antes del cambio.',
  },
  'menos velocidad punta': {
    see: 'El gas va a fondo en las dos vueltas, pero tu velocidad se queda por debajo.',
    drill: 'No es de conducir. Compara el ala, la gasolina y si había un coche delante; si todo es igual, mira el desarrollo de la última marcha.',
    feel: 'La recta se hace igual de larga que en la otra vuelta.',
  },
  'algo más lento': {
    see: 'Las dos líneas de velocidad van paralelas y muy juntas.',
    drill: 'No busques nada en la recta: mejora la salida de la curva anterior 2 km/h y vuelve a mirar.',
    feel: 'La diferencia se va sola.',
  },
  'trompo o parada': {
    see: 'La velocidad cae casi a cero. Lo importante está en los 50 m de antes: el freno, el gas o el volante hacen algo que no hacen en la otra vuelta.',
    drill: 'Repite la curva tres vueltas a un 90 % y otras tres a un 95 %. Si el coche se va, mira a donde quieres ir y no levantes de golpe.',
    feel: 'Sabes de antemano lo que va a hacer el coche.',
  },
  'frenas de más': {
    see: 'Hay un pico de freno donde la referencia solo levanta un poco el gas.',
    drill: 'Primero cambia el toque de freno por levantar el gas. Cuando sea cómodo, levanta la mitad. Y luego, nada.',
    feel: 'El coche pasa asentado, con un hilo de gas todo el rato.',
  },
}
const SLOWER: Guide = {
  see: 'Las dos líneas de velocidad tienen la misma forma y la tuya va un poco por debajo.',
  drill: 'Repite la curva igual cinco veces. Cuando las cinco salgan iguales, sube la velocidad de paso 1 km/h.',
  feel: 'No cambia nada en tus manos: solo pasa antes.',
}
/** La guía de un error. Admite tipos guardados de versiones anteriores: sin guía, undefined. */
export const guideOf = (type: string): Guide | undefined => (type.startsWith('más lento en') ? SLOWER : (GUIDE as Record<string, Guide>)[type])

/** Lo que cambia con el coche que llevas: por dónde va el motor y qué ayudas tiene. Undefined si no hay nada propio que decir. */
export function carTip(name: string, cls: CarClass): string | undefined {
  const own = carOf(name)
  if (own) return own.drive
  if (/\b911\b|porsche.*(cup|gt3)|\b99[1-7]\b/i.test(name)) return 'Con el motor detrás, el 911 frena y tracciona como pocos, pero el morro va ligero: gira con el freno aún apretado para cargarlo, y no levantes de golpe en plena curva. En cuanto apunte a la salida, gas.'
  const tips: Partial<Record<CarClass, string>> = {
    gt: 'Un GT pesa y lleva ABS y control de tracción: frena fuerte y recto, suelta el freno mientras giras y da el gas de una vez. Con el motor delante es estable y perdona; con el motor en el centro gira más, y avisa menos.',
    prototipo: 'Con tanta carga aerodinámica puedes frenar muy fuerte arriba, pero al bajar la velocidad esa carga desaparece: hay que soltar freno enseguida. Los Hypercar no llevan ABS. En las curvas rápidas, la confianza vale más que el freno.',
    f1: 'La carga manda: el máximo de freno, nada más pisar; y se suelta según cae la velocidad. En rápido, cuanto más despacio vas, menos agarre tienes.',
    formula: 'Pesa poco y avisa pronto: manos suaves y el freno arrastrado hasta dentro. Conserva la velocidad de paso, porque el motor no la recupera.',
    indycar: 'Mucho freno arriba y salida limpia: el coche castiga dar gas con el volante girado.',
    monoplaza: 'Con goma estrecha y poca carga, el coche resbala siempre un poco: que sea progresivo. Se gana con velocidad de paso, no con frenazos.',
    turismo: 'Si tira de delante, las ruedas que giran son las que empujan: paciencia con el gas hasta que el coche apunte fuera, y arrastra el freno para que la cola ayude a girar.',
    utilitario: 'Si tira de delante, las ruedas que giran son las que empujan: paciencia con el gas hasta que el coche apunte fuera. Y no pierdas velocidad de paso: el motor tarda en devolverla.',
    calle: 'Un coche de calle se balancea: dale tiempo a apoyarse antes de pedirle más. Un gesto cada vez.',
    superdeportivo: 'Mucha potencia con goma de calle: la salida se gana con el volante recto, no con el gas pronto.',
    hiperdeportivo: 'Mucha potencia con goma de calle: la salida se gana con el volante recto, no con el gas pronto.',
    muscle: 'Pesa delante y empuja mucho detrás: frena antes, espera a que gire y sal recto.',
    clasico: 'Goma dura, frenos justos y mucho balanceo: frena pronto, gira una vez y mantén la velocidad.',
    nascar: 'Pesa mucho y frena poco: levanta antes, deja que gire y sal con el pie suave para no quemar las ruedas de atrás.',
    kart: 'El eje de atrás es rígido: la rueda de dentro tiene que levantarse para que gire. Frena fuerte, mete el volante con decisión y luego ábrelo cuanto antes. Lo que no frenas, no hay que recuperarlo.',
    rally: 'Coloca el coche antes de la curva, con el freno y el peso, y sal con el gas. Deja margen: aquí no hay otra vuelta para corregir.',
    raid: 'Coloca el coche antes de la curva y cruza los baches con el volante recto y sin frenar encima.',
    camion: 'Pesa toneladas: todo empieza antes. Un solo giro lento y el gas en cuanto esté recto.',
    drift: 'Aquí el tiempo no manda: el ángulo se sostiene con el gas y el volante solo acompaña.',
  }
  return tips[cls]
}

/** Qué pide una curva según lo rápido que se pasa. */
export function cornerTip(apexKmh: number, straightAfterM: number): string {
  const long = straightAfterM >= 400
  if (apexKmh < 100) return long ? 'Es una curva lenta con una recta larga detrás: lo que más vale es la salida, aunque la entrada parezca lenta.' : 'Es una curva lenta: aquí el freno arrastrado hasta dentro es lo que hace girar al coche.'
  if (apexKmh < 170) return long ? 'Es una curva media con una recta larga detrás: busca llegar a fondo cuanto antes.' : 'Es una curva media: un solo giro de volante y nada de esperar sin pedales.'
  return 'Es una curva rápida: cuenta la velocidad con la que entras y no moverle el peso al coche. Suelta el freno pronto y con suavidad, y mantén un hilo de gas.'
}
