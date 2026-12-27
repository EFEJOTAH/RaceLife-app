// Lo que el coach tiene que saber de cada categoría: el coche, las reglas, cómo se conduce, qué mirar en los datos y qué entrenar.
// Las cifras y las reglas están contrastadas en `src`; cómo conducirlo y entrenarlo es lo que piden ese peso, esa carga y esa tracción.
import { plain } from '../lib/text'
import { carOf } from './garage'
import type { SourceId } from './sources'

export type Aspect = 'car' | 'rules' | 'drive' | 'data' | 'train'
export interface Category {
  id: string
  name: string
  /** cómo la nombra la gente, ya sin acentos */
  is: RegExp
  text: Record<Aspect, string>
  src: SourceId
  rulesSrc?: SourceId
}

export const CATEGORIES: Category[] = [
  {
    id: 'f1', name: 'Fórmula 1', is: /\bf ?1\b(?! ?(gtr|lm))|formula (1|uno|one)\b/, src: 'f1', rulesSrc: 'f1Race',
    text: {
      car: 'El Fórmula 1 de 2026 pesa 768 kilos como mínimo, mide 1,90 de ancho y tiene un motor V6 turbo de 1,6 litros con unos 400 kilovatios más un eléctrico de 350. No hay MGU-H ni DRS: los alerones se abren en recta y se cierran en curva, y a menos de un segundo del de delante tienes el modo de adelantamiento.',
      rules: 'La carrera son unos 305 kilómetros. En seco hay que usar dos compuestos distintos, así que se para al menos una vez. En clasificación, la Q1 dura 18 minutos y elimina a seis, la Q2 dura 15 y la Q3, 13, con los diez primeros. Puntúan diez coches, con 25 para el ganador; en el sprint, ocho, con 8 para el ganador.',
      drive: 'Pisa el freno a tope arriba, que es donde hay carga, y suéltalo según baja la velocidad. Un solo giro de volante y el gas en cuanto apunte. La batería manda: gasta en la salida de las curvas que dan a recta, y recarga levantando un poco antes de las frenadas largas.',
      data: 'Mira el pico de freno, que tiene que llegar enseguida; la caída del pedal, que tiene que seguir a la velocidad; y la velocidad en las curvas rápidas, donde está la carga. En la recta, busca el punto en que deja de acelerar: ahí se acabó la batería.',
      train: 'Primero, diez frenadas seguidas llegando al máximo sin bloquear. Después, las curvas rápidas: sube tres kilómetros por hora por tanda sin levantar a medias. Al final, tandas de cinco vueltas iguales gastando la misma energía.',
    },
  },
  {
    id: 'f2', name: 'Fórmula 2', is: /\bf ?2\b|formula (2|dos)\b/, src: 'f2',
    text: {
      car: 'El Fórmula 2 es un Dallara con un V6 turbo de 3,4 litros y 620 caballos, atrás y con propulsión trasera. Pesa 795 kilos con piloto y combustible, y lleva cambio secuencial de seis marchas y ruedas Pirelli de 18 pulgadas.',
      rules: 'Todos corren con el mismo chasis y el mismo motor: la diferencia la ponen el piloto y el reglaje. Hay una carrera corta y otra larga con parada, así que la goma se gestiona de forma distinta en cada una.',
      drive: 'Sin control de tracción y con turbo, el gas entra por escalones: ábrelo progresivo y con el volante ya abriéndose. Frena fuerte arriba y arrastra poco. Castiga mucho patinar: esa rueda ya no vuelve.',
      data: 'Compara la velocidad de las ruedas de atrás con las de delante al salir: si se separan, patinas. Y mira la temperatura trasera vuelta a vuelta: es la primera que se va.',
      train: 'Tandas de ocho vueltas en las que la última no sea más de medio segundo peor que la segunda. Eso enseña a cuidar la goma de atrás.',
    },
  },
  {
    id: 'f3', name: 'Fórmula 3', is: /\bf ?3\b|formula (3|tres)\b/, src: 'f3',
    text: {
      car: 'El Fórmula 3 es un Dallara con un V6 atmosférico de 3,4 litros y 380 caballos. Pesa 673 kilos con el piloto y tiene propulsión trasera y cambio secuencial de seis marchas.',
      rules: 'Mismo coche para todos y parrillas muy largas: la clasificación pesa muchísimo, porque el aire sucio y el tráfico no dejan remontar con facilidad.',
      drive: 'Tiene mucha más carga que motor: la velocidad que pierdes en el vértice no la recuperas en la recta. Frena más tarde y menos rato, y conserva la velocidad de paso en las rápidas.',
      data: 'La velocidad mínima de las curvas rápidas y medias es tu dato número uno. El segundo, cuántos metros vas a fondo.',
      train: 'Elige una curva rápida y sube la mínima de dos en dos kilómetros por hora, sin perder salida. Luego, dos vueltas lanzadas seguidas, como en clasificación.',
    },
  },
  {
    id: 'f4', name: 'Fórmula 4', is: /\bf ?4\b|formula (4|cuatro)\b/, src: 'f4',
    text: {
      car: 'Un Fórmula 4 como el Tatuus lleva un motor turbo de 1,4 litros con unos 180 caballos, y pesa 570 kilos con el piloto. Cambio secuencial de seis marchas y propulsión trasera.',
      rules: 'Es el primer escalón tras el kart, con el mismo coche para todos y carreras cortas. Aquí el rebufo decide: con tan poca potencia, un buen rebufo vale más que un reglaje.',
      drive: 'Poca potencia y poco peso: no lo frenes de más. Arrastra el freno hasta el vértice para que gire y ve a fondo muy pronto. Cada corrección de volante frena el coche.',
      data: 'Suma los metros a fondo y mira las correcciones de volante. Si giras y corriges, estás entrando pasado o soltando el freno de golpe.',
      train: 'Practica la salida: el gas a fondo dos metros antes cada tres vueltas, hasta que tengas que levantar. Ahí está tu límite.',
    },
  },
  {
    id: 'hypercar', name: 'Hypercar', is: /hyper ?car|\blmdh\b|\blmh\b|\bgtp\b|hiper ?car/, src: 'lmh', rulesSrc: 'lmu',
    text: {
      car: 'Los Hypercar pesan 1.030 kilos como mínimo y tienen 500 kilovatios, unos 680 caballos, sumando motor e híbrido. Un LMH puede dar hasta 200 kilovatios con las ruedas de delante, por encima de cierta velocidad; un LMDh lleva un híbrido igual para todos, de 50 kilovatios y detrás. El BoP los iguala.',
      rules: 'La energía de cada relevo está limitada: gasolina y batería cuentan juntas, y a eso se le llama energía virtual. En Le Mans Ultimate, si llegas a cero te cae un stop and go de cien segundos. En el Mundial, un piloto bronce no puede correr en esta clase.',
      drive: 'No lleva ABS: frena fortísimo arriba y suelta enseguida, porque la carga se va con la velocidad. En las rápidas, confía en el agarre. Y con tracción delantera híbrida, el morro tira al salir: espera a que apunte antes de ir a fondo.',
      data: 'Mira la energía por vuelta antes que el tiempo: es la que decide el relevo. Luego, los bloqueos al final de la frenada y la velocidad en las curvas rápidas.',
      train: 'Haz un relevo entero gastando lo mismo cada vuelta, levantando antes de las frenadas largas. Cuando te salga con poca diferencia entre vueltas, busca ritmo.',
    },
  },
  {
    id: 'lmp1', name: 'LMP1', is: /\blmp ?1\b/, src: 'lmp1',
    text: {
      car: 'El LMP1 fue la clase reina de Le Mans hasta 2020: prototipos cerrados, muy ligeros y con mucha carga. Los de fábrica eran híbridos: un Porsche 919 sumaba cerca de 900 caballos entre el motor de gasolina, detrás, y el eléctrico, delante.',
      rules: 'La energía eléctrica y el combustible de cada vuelta estaban limitados, así que se corría a base de recuperar y repartir. En 2021 los sustituyeron los Hypercar.',
      drive: 'Sale de las curvas a las cuatro ruedas: abre volante pronto y a fondo. Levanta antes del final de recta para recargar, y frena a tope arriba, donde hay carga. En lo rápido, confía: cuanto más deprisa, más agarre.',
      data: 'Dónde se acaba el empuje eléctrico en cada recta, cuánto levantas antes de frenar y si el pico de freno llega arriba del todo.',
      train: 'Tandas de cinco vueltas gastando lo mismo en todas. Después, curvas rápidas subiendo de 5 en 5 kilómetros por hora.',
    },
  },
  {
    id: 'gte', name: 'GTE y GT2', is: /\bgte\b|\bgtlm\b|\bgt ?2\b(?! ?rs)/, src: 'gte', rulesSrc: 'gt2',
    text: {
      car: 'El GTE, que antes se llamaba GT2, era el GT más rápido de Le Mans: unos 500 caballos y 1.245 kilos de base. Se parece a un GT3, pero sin ABS y con más carga. Corrió su última carrera en 2023, y lo sustituyó el LMGT3.',
      rules: 'Hay otro GT2, el de SRO, pensado para aficionados: entre 640 y 700 caballos, más que un GT3, pero con poca carga, más cerca de un GT4. Corre recto como un avión y en curva pide calma.',
      drive: 'En un GTE frenas tú: pico fuerte y corto, y suelta en cuanto baja la velocidad, porque sin ABS la rueda de dentro se bloquea al girar. En un GT2 de SRO frena antes, que llegas mucho más rápido, y sal con el volante recto.',
      data: 'Si alguna rueda se clava al final de la frenada, y cuánto tardas en soltar el freno desde el pico.',
      train: 'Diez frenadas en el mismo punto, buscando el máximo sin bloquear. Después, soltar el freno mientras giras, cada vez un poco más tarde.',
    },
  },
  {
    id: 'gt1', name: 'GT1', is: /\bgt ?1\b/, src: 'gt1',
    text: {
      car: 'Hubo dos GT1. Los de los noventa, como el McLaren F1 GTR o el Porsche 911 GT1, eran casi prototipos con unos 600 caballos. Los de después de 2005, como el Maserati MC12 o el Corvette, eran GT muy potentes.',
      rules: 'En los noventa bastaba con hacer unos pocos coches de calle para poder correr, y las marcas acabaron haciendo coches de carreras con matrícula. Por eso la primera época se acabó en 1998.',
      drive: 'Hay más motor que goma. Frena recto y sin ABS, gira una vez y no des gas hasta que puedas ir abriendo el volante. Una marcha más larga a la salida suele ser más rápida.',
      data: 'El gas a la salida: si lo das y lo quitas, lo diste pronto. Y las ruedas de atrás, que son las que se acaban.',
      train: 'Salidas de curva lenta con una marcha más de la que pide el cuerpo, hasta que el gas suba sin tener que levantar.',
    },
  },
  {
    id: 'groupc', name: 'Grupo C', is: /gr(o)?up[o]? c\b/, src: 'groupC',
    text: {
      car: 'Los prototipos cerrados de los ochenta, con efecto suelo y motor libre: del bóxer turbo del Porsche 962 al rotativo del Mazda 787B. En 1988 uno pasó de 400 kilómetros por hora en Le Mans.',
      rules: 'El motor era libre, pero el combustible no: 800 kilos como mínimo, un depósito de 100 litros y solo cinco paradas en 1.000 kilómetros.',
      drive: 'El suelo da la carga: en lo rápido, gas constante y nada de brusquedades. En lo lento pesa y el turbo tarda: pide el gas antes, suave, y con el volante abriéndose. Baja marchas igualando el motor.',
      data: 'Cuánto tarda en llegar la fuerza desde que pisas el gas, y cuánta gasolina gastas por vuelta: la carrera se ganaba ahí.',
      train: 'Vueltas levantando 50 metros antes de frenar: aprende cuánto gastas de menos y qué poco pierdes.',
    },
  },
  {
    id: 'groupb', name: 'Grupo B', is: /gr(o)?up[o]? b\b/, src: 'groupB',
    text: {
      car: 'Los rallies de 1982 a 1986: sin límite de presión de turbo, pasaron de unos 250 caballos a más de 500 en cinco años. Un Lancia Delta S4 podía correr con solo 890 kilos.',
      rules: 'El peso mínimo dependía de la cilindrada: 960 kilos para un Audi Quattro o un Lancia 037, y 890 para un Peugeot 205 Turbo 16 o un Delta S4. Se prohibieron después de los accidentes de 1986.',
      drive: 'El turbo tarda y después llega de golpe: pisa el gas antes de la curva, sujeta el coche con el pie izquierdo en el freno y suéltalo cuando apunte. Deja margen siempre.',
      data: 'El tiempo entre que pisas el gas y el coche empuja, y si frenas y aceleras a la vez para tener el turbo despierto.',
      train: 'Una horquilla repetida: freno con el pie izquierdo sin soltar del todo el gas, hasta salir con el turbo ya cargado.',
    },
  },
  {
    id: 'lmp2', name: 'LMP2', is: /\blmp ?2\b|oreca/, src: 'lmp2',
    text: {
      car: 'El LMP2 que corre casi todo el mundo es el Oreca 07: un V8 atmosférico Gibson de 4,2 litros y unos 930 kilos. La potencia ha cambiado con el reglamento, entre unos 540 y 600 caballos.',
      rules: 'Es una clase con el mismo motor para todos y tripulaciones con pilotos no profesionales. Desde 2024 no corre la temporada completa del Mundial, pero sigue teniendo sitio reservado en Le Mans.',
      drive: 'Es ligero y con mucha carga: se conduce como un monoplaza. Frenada corta y fuerte, volante suave y mucha velocidad en las rápidas. No tiene híbrido que te empuje: la salida la pones tú.',
      data: 'Velocidad mínima en las rápidas y pico de freno. Si el pico llega tarde, desaprovechas la carga.',
      train: 'Practica adelantar GT sin perder tiempo: decide antes de la frenada, por dentro o en la recta siguiente, nunca en medio de la curva.',
    },
  },
  {
    id: 'lmp3', name: 'LMP3', is: /\blmp ?3\b|ligier|js ?p3/, src: 'lmp3',
    text: {
      car: 'El LMP3 actual lleva un V6 biturbo Toyota de 3,4 litros con 470 caballos y cambio secuencial de seis marchas. Mide 4,60 de largo y 1,90 de ancho.',
      rules: 'Se creó en 2015 como la puerta de entrada a los prototipos, para pilotos y equipos nuevos, con los costes limitados.',
      drive: 'Tiene menos carga que un LMP2 y más par abajo: frena recto y espera con el gas hasta abrir el volante. Es buena escuela de freno: si lo arrastras de más, la cola se mueve.',
      data: 'Fíjate en la salida de las lentas: cuánto tardas de tocar el gas a ir a fondo. Con turbo, un segundo intento cuesta más que esperar.',
      train: 'En la curva más lenta, retrasa el gas hasta poder darlo de una vez y sin levantar. Repite hasta que el trazo de gas sea una rampa limpia.',
    },
  },
  {
    id: 'gt3', name: 'GT3', is: /\b(lm)?gt ?3\b(?! ?(rs|cup))|\bgtd\b/, src: 'gt3', rulesSrc: 'gtwc',
    text: {
      car: 'Un GT3 pesa entre 1.200 y 1.300 kilos y tiene entre 500 y 600 caballos. Sale de un coche de calle y corre con BoP: peso, potencia y altura se ajustan para que coches muy distintos vayan igual. Lleva ABS y control de tracción regulables.',
      rules: 'Las tripulaciones se forman con la categoría de los pilotos: bronce, plata, oro y platino. En el GT World Challenge hay carreras al esprint y de resistencia, con las 24 Horas de Spa como cita grande. En el Mundial y en Le Mans la clase se llama LMGT3.',
      drive: 'Frena fuerte y recto hasta donde el ABS empieza a trabajar, no más allá, y suelta el freno mientras giras para que el morro muerda. En las lentas manda la salida: un poco más de paciencia y gas de una vez.',
      data: 'Mira cuánto rato trabaja el ABS y el control de tracción: si están siempre metidos, te comen metros. Y compara la suelta del freno con la vuelta buena: ahí se gana la rotación.',
      train: 'Baja el ABS y el control de tracción de uno en uno, cinco vueltas cada vez. Quédate con el más bajo con el que tus vueltas sigan iguales.',
    },
  },
  {
    id: 'gt4', name: 'GT4', is: /\bgt ?4\b(?! ?rs)/, src: 'gt4',
    text: {
      car: 'Un GT4 tiene entre 350 y 450 caballos y pesa entre 1.350 y 1.450 kilos. Está mucho más cerca del coche de calle que un GT3: poca carga aerodinámica y electrónica más sencilla, con ABS y control de tracción.',
      rules: 'Es la clase de entrada a los GT, pensada para pilotos aficionados, y también corre con BoP.',
      drive: 'Casi todo el agarre es mecánico: frena antes que en un GT3 y deja que el coche se apoye. No tiene motor para arreglar errores, así que conserva la velocidad de paso. En seco, el control de tracción te suele sobrar.',
      data: 'Velocidad mínima y tiempo sin pisar ningún pedal. En un GT4, cada décima en rueda libre cuesta el doble que en un GT3.',
      train: 'Practica la frenada larga y suave: el mismo punto, menos presión al final. Cuando la mínima suba dos o tres kilómetros por hora, has aprendido el coche.',
    },
  },
  {
    id: 'cup', name: 'Porsche 911 Cup', is: /porsche (911 )?(gt3 )?cup|carrera cup|super ?cup|911 (gt3 )?cup|gt3 cup/, src: 'cup',
    text: {
      car: 'El 911 Cup lleva un bóxer atmosférico de 4 litros con unos 520 caballos detrás del eje trasero. Desde el modelo de 2026 trae ABS de carreras de serie; los anteriores van sin él.',
      rules: 'Es una copa: todos con el mismo coche. Las carreras son cortas y sin parada, así que clasificación y salida lo son casi todo.',
      drive: 'El peso va detrás: frena y tracciona como nadie, pero el morro va ligero. Gira con freno todavía puesto, para cargarlo, y no levantes de golpe en plena curva, porque la cola se adelanta. En cuanto apunte, gas.',
      data: 'Mira que el freno baje en rampa hasta el vértice y que no haya un levantón de gas a media curva. Esos dos trazos lo explican casi todo.',
      train: 'En una curva media, alarga la suelta del freno un poco más cada tres vueltas, hasta que el morro entre solo.',
    },
  },
  {
    id: 'indycar', name: 'IndyCar', is: /indy ?car|\bindy\b(?! ?500)/, src: 'indycar',
    text: {
      car: 'El IndyCar es un Dallara con un V6 biturbo de 2,2 litros y un pequeño híbrido. La potencia cambia con la pista: unos 550 caballos en los óvalos grandes y 650 en circuitos y óvalos cortos, más el push to pass. Pesa unos 750 kilos en óvalo y 767 en circuito.',
      rules: 'Se corre en circuitos, calles y óvalos con el mismo coche. En circuito y calles hay un tiempo total de push to pass por carrera, y lo gastas cuando quieras.',
      drive: 'En circuito, frena fuerte arriba y sal con el volante abierto. En óvalo todo es suave: entra levantando lo justo, sin cambiar de línea, y mira el aire del de delante, porque te quita morro.',
      data: 'En óvalo, el ángulo de volante a mitad de curva: si crece vuelta a vuelta, el morro se va. En circuito, el tiempo desde el vértice hasta fondo.',
      train: 'En óvalo, tandas de veinte vueltas con el mismo trazo. En circuito, practica usar el push to pass solo desde la salida de la curva que da a la recta larga.',
    },
  },
  {
    id: 'nascar', name: 'NASCAR', is: /nascar|stock ?car|cup series/, src: 'nascarCar', rulesSrc: 'chase',
    text: {
      car: 'El NASCAR Next Gen pesa 1.451 kilos sin piloto ni gasolina. Lleva un V8 delante, cambio secuencial de cinco marchas y difusor trasero. Son 670 caballos en los óvalos de milla y media y, desde 2026, 750 en los de menos de milla y media y en circuitos.',
      rules: 'Cada carrera tiene tramos: los dos primeros dan puntos a los diez primeros, y ganar da 55. Tras 26 carreras, los 16 mejores disputan el Chase: diez carreras en las que gana el que más puntos suma, sin eliminaciones.',
      drive: 'Pesa mucho y frena poco: levanta antes, deja que gire solo y da gas cuando puedas mantenerlo. Suelto es que se va de atrás; apretado, que no gira. Si aprieta, entra más despacio y abre más tarde.',
      data: 'Mira la temperatura de la delantera derecha y cuánto volante llevas a mitad de curva. Y el punto en que levantas: tiene que ser el mismo siempre.',
      train: 'Tandas de treinta vueltas: lo que cuenta es la media de las diez últimas. Prueba también otra línea, más arriba, porque la vas a necesitar.',
    },
  },
  {
    id: 'fe', name: 'Fórmula E', is: /formula e\b|\bfe\b|monoplaza electrico/, src: 'fe', rulesSrc: 'feRace',
    text: {
      car: 'El Fórmula E de cuarta generación da 600 kilovatios en clasificación y en modo ataque, y 450 en carrera, siempre con tracción a las cuatro ruedas. Pesa 1.016 kilos, tiene unos 51 kilovatios hora útiles y puede recuperar hasta 700 kilovatios al frenar.',
      rules: 'El modo ataque da más potencia un rato, pero hay que pasar por una zona fuera de la trazada para activarlo. En algunas carreras hay además una parada obligatoria de carga rápida de 30 segundos. Con safety car se añaden vueltas.',
      drive: 'Se gana ahorrando: levanta pronto en la recta y deja que frene el motor, que así devuelve energía. Ir a rebufo gasta menos, y por eso nadie quiere ir primero hasta el final.',
      data: 'La energía gastada por vuelta frente a la prevista. Una vuelta rápida que gasta un cinco por ciento más es una vuelta mala.',
      train: 'Haz la misma vuelta con un diez por ciento menos de energía perdiendo lo mínimo. Eso se consigue levantando antes, no yendo despacio en las curvas.',
    },
  },
  {
    id: 'rally', name: 'Rally', is: /\bwrc\b|\brally ?[12345]\b|\brallys?\b(?! ?(raid|cross|dakar))|coche de rally/, src: 'rally1', rulesSrc: 'wrcPoints',
    text: {
      car: 'Un Rally1 pesa 1.180 kilos desde 2025, cuando se quitó el híbrido, y tiene motor turbo de 1,6 litros y tracción total. Un Rally2 también es 1,6 turbo y total, con unos 290 caballos y 1.230 kilos.',
      rules: 'Se corre contra el reloj, por tramos. En el Mundial, el ganador suma 25 puntos; el domingo reparte otros a los cinco mejores del día, y el último tramo da de 5 a 1. Las asistencias están tasadas: 15 minutos por la mañana, 30 a mediodía y 45 por la noche.',
      drive: 'Coloca el coche antes de la curva, con el freno y el peso, y sal con el gas. Entra más despacio de lo que crees y sal antes. En tierra, busca el carril limpio; en asfalto, traza como en circuito, sin cortar donde haya grava.',
      data: 'Compara la velocidad de salida y los metros a fondo entre curvas. Y mira los frenazos a mitad de curva: casi siempre son una nota mal oída o una entrada pasada.',
      train: 'Repite un tramo corto tres veces: la primera al ochenta por ciento, la segunda siguiendo las notas al pie de la letra y la tercera a ritmo. Si mejoras en la segunda, te falta confianza en las notas.',
    },
  },
  {
    id: 'dakar', name: 'Rally raid y Dakar', is: /dakar|rally ?raid|\bt1 ?(\+|plus)?\b|\bbaja\b/, src: 'dakar', rulesSrc: 'dakarSpeed',
    text: {
      car: 'Un T1+ como el Ford Raptor del Dakar pesa 2.010 kilos como mínimo, mide 2,30 de ancho y tiene unos 360 caballos con tracción total. Las ruedas son de 37 pulgadas y la suspensión tiene unos 350 milímetros de recorrido.',
      rules: 'Se navega con libro de ruta, y saltarse un punto de paso cuesta más que ir despacio. La velocidad está limitada en las especiales: 170 kilómetros por hora en los Ultimate y 135 en los Challenger.',
      drive: 'Mira lejos y lee el terreno: los baches se cruzan con el volante recto y sin frenar encima, porque frenando la suspensión ya va comprimida. En dunas, mantén la inercia y corona despacio.',
      data: 'Los impactos y las veces que frenas dentro de un bache. Un coche entero al final del día vale más que un minuto.',
      train: 'Practica soltar el freno justo antes del bache y dar un toque de gas para levantar el morro.',
    },
  },
  {
    id: 'rx', name: 'Rallycross', is: /rally ?cross|\brx1?\b/, src: 'rx',
    text: {
      car: 'Un RX1 es un turbo de 2 litros con cerca de 600 caballos y tracción total, con cambio secuencial de seis marchas. El circuito mezcla asfalto y tierra.',
      rules: 'Hay mangas de cuatro vueltas con tres a cinco coches, semifinales y final de seis vueltas. En cada carrera hay que pasar una vez por la joker, un desvío más largo.',
      drive: 'La salida decide: reacciona y sujeta el patinaje. En tierra, coloca el coche antes de girar; en asfalto, línea limpia. Si vas atascado, haz la joker pronto y corre con pista libre.',
      data: 'Los primeros tres segundos de la salida y la velocidad al pasar de tierra a asfalto: ahí la goma llega sucia y engaña.',
      train: 'Diez salidas seguidas buscando el mismo patinaje, y después la vuelta con joker cronometrada aparte.',
    },
  },
  {
    id: 'tcr', name: 'Turismos TCR', is: /\btcr\b|\bbtcc\b|\bwtcr\b|turismos?\b|touring/, src: 'tcr', rulesSrc: 'btcc',
    text: {
      car: 'Un TCR es un turismo de tracción delantera con motor turbo. Pesa 1.250 kilos con cambio de serie o 1.285 con cambio de carreras, con el piloto dentro, y el BoP le suma o le quita. Casi el sesenta por ciento del peso va delante.',
      rules: 'Carreras cortas y con contacto. En el británico, el BTCC, el híbrido se ha cambiado por un extra de turbo, el combustible es renovable y desde 2026 hay carreras de clasificación los sábados.',
      drive: 'La rueda de delante frena, gira y empuja: no le pidas las tres a la vez. Arrastra el freno para que la cola ayude a girar, y espera con el gas hasta que el coche apunte fuera. Si subvira al salir, levanta un poco, no gires más.',
      data: 'El ángulo de volante con el gas puesto: si crece, estás arrastrando el morro. Y la temperatura delantera: con ella se va tu carrera.',
      train: 'En una curva lenta, retrasa el gas y compara la velocidad cien metros después. Verás que esperar sale más rápido.',
    },
  },
  {
    id: 'dtm', name: 'DTM', is: /\bdtm\b/, src: 'dtm',
    text: {
      car: 'El DTM corre desde 2021 con coches GT3. Antes, los de Clase 1 eran prototipos con silueta de turismo, con mucha más carga y menos peso.',
      rules: 'Son carreras al esprint con un solo piloto por coche, sin relevos: todo el fin de semana es tuyo. Lo organiza el ADAC desde 2023.',
      drive: 'Condúcelo como un GT3 al esprint: goma siempre atacada, frenada en el límite del ABS y nada de guardar para luego.',
      data: 'La vuelta de salida de boxes y la primera lanzada: en carreras cortas se gana ahí.',
      train: 'Vueltas de clasificación: calienta, una lanzada y a boxes. Diez veces. Busca que la primera ya sea buena.',
    },
  },
  {
    id: 'supercars', name: 'Supercars de Australia', is: /super ?cars? (de )?australia|v8 supercars?|\bsupercars\b|bathurst 1000/, src: 'supercars',
    text: {
      car: 'Un Supercar australiano pesa 1.335 kilos con el piloto y sin gasolina, con un V8 delante y propulsión trasera. Tiene poquísima carga, unos 140 kilos a 200 por hora al empezar esta generación, y algo más desde 2024.',
      rules: 'Mezcla carreras al esprint con pruebas largas a dos pilotos, y la grande es Bathurst. Todos los motores de un mismo modelo los hace un único preparador, sellados.',
      drive: 'Mucho motor y poca carga: el agarre es mecánico. Frena recto, no te lances sobre los pianos y dosifica el gas con el pie, porque detrás no hay ayuda.',
      data: 'El patinaje de la rueda trasera y la temperatura trasera por tanda.',
      train: 'Sal de cada curva lenta sin una sola corrección de volante durante diez vueltas.',
    },
  },
  {
    id: 'supergt', name: 'Super GT', is: /super ?gt\b|\bgt ?500\b|\bgt ?300\b/, src: 'superGt', rulesSrc: 'superGt26',
    text: {
      car: 'El Super GT japonés tiene dos clases: los GT500, prototipos con más de 650 caballos y muchísima carga, y los GT300, entre 400 y 550 caballos y con mucha menos carga.',
      rules: 'Hay lastre por éxito: cuantos más puntos llevas, más peso cargas, y a partir de 50 kilos en GT500 se te recorta también el caudal de gasolina. Corren dos pilotos por coche, con las dos clases mezcladas.',
      drive: 'En GT500 manda la carga: freno fuerte arriba y confianza en las rápidas. En GT300, línea previsible, porque te van a doblar muchas veces.',
      data: 'Las vueltas con tráfico aparte de las limpias. Lo que pierdes al doblar o al ser doblado es tuyo para mejorar.',
      train: 'Practica con parrilla de dos clases y cuenta cuánto pierdes en cada cruce. Menos de medio segundo está bien.',
    },
  },
  {
    id: 'superformula', name: 'Super Formula', is: /super ?formula/, src: 'superFormula',
    text: {
      car: 'El Super Formula japonés es un Dallara de 650 kilos con un motor turbo de 2 litros y 550 caballos, más unos 50 de un botón de adelantamiento.',
      rules: 'Mismo chasis para todos y motor Honda o Toyota. El botón de potencia extra es limitado: se gasta para atacar o para defender.',
      drive: 'Es ligero y con mucha carga: en curva rápida, no levantes a medias. Manos muy suaves y freno corto y fuerte.',
      data: 'La velocidad en las curvas de más de 200 por hora. Un levantón de medio segundo ahí es lo más caro de la vuelta.',
      train: 'Un sector rápido repetido, subiendo de poco en poco, con la misma línea siempre.',
    },
  },
  {
    id: 'kart', name: 'Karting', is: /\bkarts?\b|karting|\bkz2?\b|rotax/, src: 'kz', rulesSrc: 'kzWeight',
    text: {
      car: 'Un kart no tiene suspensión ni diferencial: el chasis se dobla y hace de muelle. El KZ, el de marchas, lleva un dos tiempos de 125 con cerca de 50 caballos y se acerca a los 180 kilómetros por hora.',
      rules: 'En KZ, kart y piloto juntos pesan 175 kilos como mínimo. Se corre por mangas, prefinal y final, así que en cada salida te juegas la siguiente.',
      drive: 'Con el eje de atrás rígido, la rueda trasera de dentro tiene que levantarse para girar: mete el volante con decisión y ábrelo enseguida. Frena recto y corto. El que lleva el volante girado más rato va más lento.',
      data: 'Las revoluciones mínimas en cada curva: si caen, has frenado o girado de más. Y el tiempo con el volante cruzado.',
      train: 'Vueltas con un solo golpe de volante por curva. Y después, frenadas en el mismo metro diez veces seguidas.',
    },
  },
  {
    id: 'motogp', name: 'MotoGP', is: /moto ?gp|moto ?[23]\b/, src: 'motogp',
    text: {
      car: 'En 2026 una MotoGP es de 1.000 centímetros cúbicos y pesa 157 kilos como mínimo. En 2027 bajan a 850 centímetros cúbicos y 153 kilos.',
      rules: 'En 2027 se prohíben todos los dispositivos que bajan la moto, también los de la salida, y se recorta la aerodinámica.',
      drive: 'En moto se frena recto y muy fuerte, se tumba soltando el freno y se levanta cuanto antes para dar gas con la parte ancha de la goma. Yo mido coches: de moto solo te cuento lo básico.',
      data: 'Lo primero es la frenada y cuánto tardas en levantar la moto al salir. Pero mi telemetría es de coches.',
      train: 'La base es la misma que en coche: una curva cada vez y mirar lejos.',
    },
  },
]

const ASKED: [Aspect, RegExp][] = [
  ['train', /entren|practic|ejercicio|mejorar|mejoro/],
  ['data', /telemetr|\bdatos\b|grafica|(que|donde) (miro|mirar|debo mirar|hay que mirar)|fijarme|me fijo/],
  ['drive', /conduc|pilot|\bllev(o|a|ar|as)\b|\bfren(o|a|ar)\b|tecnica|truco|consejo|se (toma|va) rapido|ir (mas )?rapido/],
  ['rules', /regla|norma|formato|clasificacion|\bqualy\b|punto|punt[uú]a|carreras?\b|parada|\bdura\b|energia|campeonato|obligatori/],
  ['car', /pesa|\bpeso\b|potencia|caballos|motor|cuant|mide|traccion|coche|ficha|cifras|tecnic|kilovatio/],
]
/** Se pide saber algo de la categoría, no cómo va uno de sus coches en esta carrera. */
const WANTS = /^(y )?(que|como|cuant|cual|explica|hablame|cuentame|ensename|dame|dime|para que|consejo|tecnica|ficha|reglas|formato)/
const LIVE = /\b(delante|detras|primero|lider|ultim[oa]|adelanto|pillo|pilla|alcanz|a cuanto|ahora|quien|quienes|quedan|voy|van)\b/

export const categoryOf = (text: string): Category | undefined => {
  const t = plain(text)
  // la más concreta primero: «Super Formula» y «911 GT3 Cup» también encajan en otras
  return CATEGORIES.filter((c) => c.is.test(t)).sort((a, b) => Number(SPECIFIC.has(b.id)) - Number(SPECIFIC.has(a.id)))[0]
}
/** La categoría del coche que se lleva: la de su ficha si la tiene; si no, por el nombre. */
export const categoryOfCar = (name: string): Category | undefined => {
  const own = carOf(name)
  return own ? CATEGORIES.find((c) => c.id === own.cat) : categoryOf(name)
}
const SPECIFIC = new Set(['cup', 'groupc', 'groupb',  'superformula', 'supergt', 'dakar', 'rx', 'dtm', 'fe'])

/** Qué contesta el coach de una categoría: la que se nombra o, si se dice «mi categoría», la del coche. */
export function categorySaid(question: string, mine?: Category): { text: string; /** solo en los datos y las reglas: el consejo no sale de esa página */ src?: SourceId } | undefined {
  const q = plain(question).replace(/[¿?¡!.,]/g, '').trim()
  if (!WANTS.test(q) || LIVE.test(q)) return undefined
  if (/modo (de )?adelant|overtake|\bboost\b|megajulio/.test(q)) return undefined // eso lo cuenta el libro técnico
  const c = categoryOf(q) ?? (/(mi|esta) (categoria|clase)|esta categoria/.test(q) ? mine : undefined)
  if (!c) return undefined
  if (/diferencia|compar|\bo un\b/.test(q)) {
    const [a, b] = CATEGORIES.filter((x) => x.is.test(q))
    if (b) return { text: [a, b].map((x) => `${x.name}: ${x.text.car.match(/^.*?\.(?=\s|$)/)![0]}`).join(' '), src: a.src }
  }
  const aspect = ASKED.find(([, re]) => re.test(q))?.[0] ?? 'car'
  return { text: c.text[aspect], src: aspect === 'car' ? c.src : aspect === 'rules' ? c.rulesSrc ?? c.src : undefined }
}
