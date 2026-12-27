// Los coches que lleva el piloto, uno a uno: qué motor tiene, dónde va, cuánto pesa y cómo se conduce por eso.
// Las cifras están contrastadas en `page`; lo que se hace con las manos sale de dónde va el peso y qué ruedas empujan.
import { plain } from '../lib/text'
import type { Source } from './sources'

/** Dónde va el motor y qué ruedas empujan: es lo que cambia la forma de conducir. */
const LAY = {
  lmh: 'El eléctrico empuja las ruedas de delante, y solo por encima de la velocidad que fija el reglamento: en curva lenta trátalo como un tracción trasera y, ya lanzado, deja que te saque. No lleva ABS: frena a tope arriba y suelta según cae la carga.',
  lmdh: 'Todo empuja por detrás: abre volante antes de dar gas, sobre todo con la goma fría. No lleva ABS: frena a tope arriba, donde hay carga, y suelta según baja la velocidad. El eléctrico también frena detrás: si bloquea atrás al entrar, manda freno delante.',
  pure: 'No lleva parte eléctrica: responde siempre igual, y por eso es fácil de leer. Empuja solo por detrás y no tiene ABS: frena a tope arriba, suelta según cae la carga y sal con el volante abriéndose.',
  lmp: 'Pesa poco, tiene mucha carga y empuja por detrás. Frena a tope arriba y ve soltando, porque la carga se va con la velocidad. En lo rápido confía en el ala; en lo lento manda la goma, así que gas con calma.',
  hybrid4: 'Sale de las curvas con las cuatro ruedas y toda la batería: abre volante pronto y a fondo. Levanta antes del final de recta para recargar, y frena a tope arriba, que es donde hay carga.',
  mid: 'Con el motor en el centro gira pronto y frena bien, pero avisa poco cuando se va de atrás. Entra con el freno arrastrado, suéltalo suave y no levantes de golpe en plena curva.',
  front: 'Con el motor delante es estable y perdona. A cambio le cuesta girar en lo lento: arrastra el freno hasta dentro para cargar el morro, espera a que apunte y sal recto, cuidando las ruedas de atrás.',
  rear: 'Con el motor detrás frena y tracciona como pocos, pero el morro va ligero: gira con el freno aún apretado para cargarlo, y no levantes de golpe en plena curva. En cuanto apunte a la salida, gas.',
  fwd: 'Tira de delante: las ruedas que giran también empujan. Frena hasta dentro para que la cola ayude, espera a que apunte y entonces gas a fondo. Si se va de atrás, gas; nunca levantes de golpe.',
  awd: 'Tira de las cuatro: frena fuerte y colócalo antes de la curva, con el freno y el peso. En cuanto apunte, gas a fondo y deja que las de delante te saquen. Si abre el morro, levanta un instante; más volante no lo arregla.',
  rwdRally: 'Empuja solo por detrás: colócalo antes con el freno y un golpe de volante, y sostén el giro con el gas. Cuanto más cruzado, más bonito y más lento: sal con el mínimo ángulo.',
  aeroF1: 'La carga manda: el máximo de freno, nada más pisar, y suéltalo según cae la velocidad. En lo rápido, cuanto más despacio pasas, menos agarre tienes. Un solo giro de volante.',
  turboF1: 'El turbo tarda y luego llega todo de golpe: pide el gas antes de lo que parece, con el pie suave, y ten el volante casi recto cuando entre. Cambias a mano: baja marchas con el coche recto.',
  oldF1: 'Tiene poca carga o ninguna: se conduce con el peso. Frena recto, gira una vez, y sostenlo con el gas mientras resbala un poco de las cuatro. Los gestos bruscos aquí se pagan.',
  classic: 'Goma y frenos de su época: frena pronto y recto, gira una vez y mantén la velocidad. No levantes en plena curva, y baja marchas igualando el motor con un golpe de gas.',
  groupC: 'Lleva turbo o mucho motor, mucha carga y cambio a mano. Da el gas un poco antes y con suavidad, con el volante ya abriéndose. En lo rápido confía en el suelo; en lo lento pesa y resbala.',
}
type Lay = keyof typeof LAY

/** Cómo lo nombra la gente o el juego (sin acentos), su nombre, la ficha, el tipo, la página de los datos y lo propio de ese coche. */
type Row = [is: RegExp, name: string, spec: string, lay: Lay, page: string, own?: string]
/** La categoría va delante de sus coches; '' si la de hoy no se parece en nada a la suya. */
const BOOK: (string | Row)[] = [
  'hypercar', // con el eléctrico delante, y los que no llevan
  [/\b499 ?p\b/, 'Ferrari 499P', 'Un V6 biturbo de 3 litros detrás y un motor eléctrico de 200 kilovatios delante. Entre los dos dan 500 kilovatios, unos 680 caballos. Pesa 1.030 kilos y tiene siete marchas.', 'lmh', 'Ferrari_499P'],
  [/\bgr ?0?10\b/, 'Toyota GR010 Hybrid', 'Un V6 biturbo de 3,5 litros detrás y un motor eléctrico de 200 kilovatios delante, con un tope conjunto de 500 kilovatios. Pesa 1.040 kilos y tiene siete marchas.', 'lmh', 'Toyota_GR010_Hybrid'],
  [/\b9 ?x ?8\b/, 'Peugeot 9X8', 'Un V6 biturbo de 2,6 litros detrás y un motor eléctrico de 200 kilovatios delante, con un tope de 500 kilovatios. El primero llevaba la misma goma en las cuatro ruedas y casi nada de alerón; el de 2024 ya lleva alerón y goma más ancha detrás.', 'lmh', 'Peugeot_9X8', 'El de 2023 vive de su suelo: evita los pianos altos.'],
  [/isotta|tipo ?6/, 'Isotta Fraschini Tipo 6', 'Un V6 turbo de 3 litros detrás y un motor eléctrico en el eje de delante. Da 500 kilovatios, pesa 1.030 kilos y tiene siete marchas.', 'lmh', 'Isotta_Fraschini_Tipo_6_LMH-C'],
  [/valkyrie/, 'Aston Martin Valkyrie LMH', 'Un V12 atmosférico de 6,5 litros en el centro, sin nada eléctrico. Da 500 kilovatios, unos 680 caballos, con siete marchas.', 'pure', 'Aston_Martin_Valkyrie_AMR-LMH'],
  [/\bs(cg|gc) ?0?07\b|glickenhaus.*0?07/, 'Glickenhaus SCG 007', 'Un V8 biturbo de 3,5 litros en el centro, sin nada eléctrico. Da 500 kilovatios y pesa 1.050 kilos, con siete marchas.', 'pure', 'Glickenhaus_SCG_007_LMH'],
  [/vanwall|vandervell/, 'Vanwall Vandervell 680', 'Un V8 atmosférico Gibson de 4,5 litros en el centro, sin nada eléctrico. Da 500 kilovatios, pesa 1.030 kilos y tiene seis marchas.', 'pure', 'Vanwall_Vandervell_680'],
  // LMDh
  [/\b963\b/, 'Porsche 963', 'Un V8 biturbo de 4,6 litros y un motor eléctrico de 50 kilovatios, los dos empujando detrás. Da 500 kilovatios, pesa 1.030 kilos y tiene siete marchas.', 'lmdh', 'Porsche_963'],
  [/v-? ?(series|lmdh)/, 'Cadillac V-Series.R', 'Un V8 atmosférico de 5,5 litros y un motor eléctrico de 50 kilovatios, los dos empujando detrás. Da 500 kilovatios, pesa 1.030 kilos y tiene siete marchas.', 'lmdh', 'Cadillac_V-Series.R', 'Sin turbo, el gas responde al instante.'],
  [/m ?hybrid/, 'BMW M Hybrid V8', 'Un V8 biturbo de 4 litros y un motor eléctrico de 50 kilovatios, los dos empujando detrás. Da 500 kilovatios, pesa 1.030 kilos y tiene siete marchas.', 'lmdh', 'BMW_M_Hybrid_V8'],
  [/\ba ?424\b/, 'Alpine A424', 'Un V6 turbo de 3,4 litros y un motor eléctrico de 50 kilovatios, los dos empujando detrás. Da 500 kilovatios, pesa 1.030 kilos y tiene siete marchas.', 'lmdh', 'Alpine_A424'],
  [/\bsc ?63\b/, 'Lamborghini SC63', 'Un V8 biturbo de 3,8 litros y un motor eléctrico de 50 kilovatios, los dos empujando detrás. Da 500 kilovatios, pesa 1.030 kilos y tiene siete marchas.', 'lmdh', 'Lamborghini_SC63'],
  [/\bgmr-? ?0*1\b/, 'Genesis GMR-001', 'Un V8 biturbo de 3,2 litros y un motor eléctrico de 50 kilovatios, los dos empujando detrás. Da unos 680 caballos, pesa 1.030 kilos y tiene siete marchas.', 'lmdh', 'Genesis_GMR-001'],
  [/\bdpi/, 'Cadillac DPi-V.R', 'Un V8 atmosférico de 5,5 litros en el centro, con unos 580 caballos y 930 kilos.', 'lmp', 'Cadillac_DPi-V.R'],
  'lmp2',
  [/oreca/, 'Oreca 07', 'Un V8 atmosférico Gibson de 4,2 litros en el centro. Desde 2021 da 536 caballos, pesa 930 kilos y tiene seis marchas.', 'lmp', 'Oreca_07', 'No lleva ABS.'],
  [/\b(js ?)?p ?217\b/, 'Ligier JS P217', 'Un V8 atmosférico Gibson de 4,2 litros en el centro, con 603 caballos y unos 930 kilos.', 'lmp', 'Ligier_JS_P217', 'No lleva ABS.'],
  'lmp3',
  [/\b(js ?)?p ?325\b/, 'Ligier JS P325', 'Un V6 biturbo Toyota de 3,4 litros en el centro, con 470 caballos y seis marchas.', 'lmp', 'Ligier_JS_P325', 'Con turbo hay mucho empuje desde abajo: usa una marcha más larga si patina.'],
  [/\b(js ?)?p ?320\b/, 'Ligier JS P320', 'Un V8 atmosférico Nissan de 5,6 litros en el centro, con 455 caballos y 950 kilos.', 'lmp', 'Ligier_JS_P320'],
  [/\bad ?25\b|adess/, 'ADESS AD25', 'Un V6 biturbo Toyota de 3,4 litros en el centro, con unos 460 caballos, 970 kilos y seis marchas.', 'lmp', 'ADESS_AD25', 'Con turbo hay mucho empuje desde abajo: usa una marcha más larga si patina.'],
  [/\bd-? ?0?9(lmp3)?\b|duqueine/, 'Duqueine D09', 'Un LMP3 con chasis de carbono y el V6 biturbo Toyota de 3,4 litros que llevan todos los LMP3 desde 2025.', 'lmp', 'Duqueine_D09', 'Con turbo hay mucho empuje desde abajo: usa una marcha más larga si patina.'],
  [/\bg ?61/, 'Ginetta G61-LT-P3 Evo', 'Un LMP3 con el V6 biturbo Toyota de 3,4 litros en el centro y seis marchas. El anterior llevaba un V8 atmosférico Nissan de 5,6 litros, con 455 caballos y 950 kilos.', 'lmp', 'Ginetta_G61-LT-P3', 'Con turbo hay mucho empuje desde abajo: usa una marcha más larga si patina.'],
  'lmp1',
  [/\b919\b/, 'Porsche 919 Hybrid', 'Un V4 turbo de 2 litros con unos 500 caballos detrás y unos 400 más eléctricos delante: cerca de 900 en total, a las cuatro ruedas.', 'hybrid4', 'Porsche_919_Hybrid'],
  [/\br ?18\b/, 'Audi R18 e-tron quattro', 'Un V6 turbodiésel detrás, de 3,7 litros hasta 2013 y de 4 desde 2014, y un motor eléctrico en las ruedas de delante. En 2014 pesaba 875 kilos.', 'hybrid4', 'Audi_R18', 'El diésel empuja desde abajo: cambia pronto.'],
  [/\bts ?0?40\b/, 'Toyota TS040 Hybrid', 'Un V8 atmosférico de 3,7 litros en el centro, ayudado por motores eléctricos, en unos 873 kilos.', 'hybrid4', 'Toyota_TS040_Hybrid'],
  [/audi r8 lmp/, 'Audi R8 LMP', 'Un V8 biturbo de 3,6 litros en el centro y seis marchas. Es el prototipo abierto que mandó en Le Mans a principios de siglo.', 'lmp', 'Audi_R8_(LMP)'],
  'gte', // antes que los GT3: comparten nombre
  [/rsr-? ?(19|gte)|911 (rsr.*(19|gte)|gte)/, 'Porsche 911 RSR-19', 'Un bóxer atmosférico de 4,2 litros, con unos 510 caballos y 1.245 kilos. Es el 911 distinto: el motor va por delante del eje trasero.', 'mid', 'Porsche_911_RSR-19', 'No lo lleves como un 911 de calle, y no lleva ABS.'],
  [/911 rsr.*2017/, 'Porsche 911 RSR de 2017', 'Un bóxer atmosférico que, por primera vez en un 911 RSR, va por delante del eje trasero.', 'mid', 'Porsche_911_RSR', 'No lo lleves como un 911 de calle, y no lleva ABS.'],
  [/\bc ?8\.?-? ?r\b/, 'Corvette C8.R', 'Un V8 atmosférico de 5,5 litros en el centro, con unos 500 caballos y 1.245 kilos.', 'mid', 'Chevrolet_Corvette_C8.R', 'En GTE no lleva ABS.'],
  [/\bc ?7\.?-? ?r\b/, 'Corvette C7.R', 'Un V8 atmosférico de 5,5 litros delante, con 491 caballos y 1.245 kilos con piloto y gasolina.', 'front', 'Chevrolet_Corvette_C7.R', 'No lleva ABS.'],
  [/488 ?gte/, 'Ferrari 488 GTE', 'Un V8 biturbo en el centro, con seis marchas y 1.245 kilos de peso base.', 'mid', 'Ferrari_488_GTE', 'No lleva ABS.'],
  [/vantage (amr )?(gte|2023)|vantage amr$/, 'Aston Martin Vantage GTE', 'Un V8 turbo de 4 litros delante, con unos 536 caballos, 1.245 kilos y seis marchas.', 'front', 'Aston_Martin_Vantage_GTE_(2018)', 'No lleva ABS.'],
  [/m8 ?gte/, 'BMW M8 GTE', 'Un V8 biturbo de 4 litros delante, con unos 600 caballos y seis marchas. Es largo: 2,88 metros entre ejes.', 'front', 'BMW_M8_GTE', 'No lleva ABS.'],
  [/458.*gt2/, 'Ferrari 458 GT2', 'Un V8 atmosférico de 4,5 litros en el centro.', 'mid', 'Ferrari_458', 'No lleva ABS.'],
  [/m3.*gt2/, 'BMW M3 GT2', 'Un V8 atmosférico delante. Ganó las 24 Horas de Nürburgring de 2010.', 'front', 'BMW_M3', 'No lleva ABS.'],
  [/evora gte/, 'Lotus Evora GTE', 'Un V6 de origen Toyota en el centro.', 'mid', 'Lotus_Evora'],
  [/scg ?0?03|glickenhaus.*0?03/, 'Glickenhaus SCG 003', 'La versión de carreras da unos 490 caballos y pesa 1.350 kilos, con seis marchas.', 'mid', 'Scuderia_Cameron_Glickenhaus_SCG_003'],
  'cup',
  [/gt3 ?cup|911 cup|992 ?s? ?(pc|cup)|carrera cup/, 'Porsche 911 GT3 Cup', 'Un bóxer atmosférico de 4 litros detrás del eje. El de la serie 992 salió con 510 caballos y unos 1.260 kilos.', 'rear', 'https://racing.porsche.com/mobil-1-supercup/911-gt3-cup', 'Sin ABS, no pises de golpe hasta el fondo.'],
  'gt3',
  [/911 ?gt3 ?r\b|99[12] ?gt3 ?r\b/, 'Porsche 911 GT3 R', 'Un bóxer atmosférico de 4,2 litros detrás del eje. Da unos 565 caballos y pesa 1.250 kilos, según el equilibrio de prestaciones.', 'rear', 'https://racing.porsche.com/cars/911-gt3-r-992'],
  [/\b296 ?(lm)?gt3|\b296$/, 'Ferrari 296 GT3', 'Un V6 biturbo de 3 litros en el centro, con unos 600 caballos. A diferencia del de calle, no lleva motor eléctrico.', 'mid', 'https://www.ferrari.com/en-EN/competizioni-gt/296-gt3-preview-details'],
  [/m4 ?(lm)?gt3/, 'BMW M4 GT3', 'Un seis cilindros en línea biturbo de 3 litros delante, con hasta 590 caballos. Es largo: 2,92 metros entre ejes.', 'front', 'https://www.press.bmwgroup.com/usa/article/detail/T0334417EN_US/bmw-m-motorsports-presents-the-new-bmw-m4-gt3', 'Con esa distancia entre ejes es muy noble en lo rápido.'],
  [/vantage.*gt3/, 'Aston Martin Vantage GT3', 'Un V8 biturbo de 4 litros delante, muy atrás y muy bajo.', 'front', 'https://racer.com/2024/02/12/aston-martin-reveals-revised-vantage-gt3-racer/'],
  [/z0?6 ?gt3|corvette.*gt3/, 'Corvette Z06 GT3.R', 'Un V8 atmosférico de 5,5 litros en el centro, con unos 500 caballos en el Mundial y unos 1.240 kilos.', 'mid', 'Chevrolet_Corvette_Z06_GT3.R'],
  [/mustang.*gt3/, 'Ford Mustang GT3', 'Un V8 atmosférico de 5,4 litros delante, con unos 550 caballos y 1.289 kilos. Lleva el cambio en el eje de atrás para repartir el peso.', 'front', 'Ford_Mustang_GT3'],
  [/huracan.*gt3/, 'Lamborghini Huracán GT3', 'Un V10 atmosférico de 5,2 litros en el centro, con unos 580 caballos en la versión Evo y 1.230 kilos.', 'mid', 'Lamborghini_Huracán'],
  [/rc ?f.*gt3/, 'Lexus RC F GT3', 'Un V8 atmosférico de 5,4 litros delante. Está homologado en 1.300 kilos.', 'front', 'https://www.toyota.com/racing/lexus-gt3/news/questions-answered-lexus-rc-f-gt3'],
  [/720 ?s ?g/, 'McLaren 720S GT3', 'Un V8 biturbo de 4 litros en el centro, en un chasis de carbono.', 'mid', 'https://cars.mclaren.com/en/customer-racing/models/720s-gt3-evo'],
  [/amg.*gt3/, 'Mercedes-AMG GT3', 'Un V8 atmosférico de 6,2 litros delante, y menos de 1.300 kilos.', 'front', 'Mercedes-AMG_GT', 'Tiene empuje desde muy abajo: usa marchas largas para no patinar.'],
  [/r8 lms.*gt4/, 'Audi R8 LMS GT4', 'Un V10 atmosférico de 5,2 litros en el centro, con unos 495 caballos y empujando solo por detrás.', 'mid', 'Audi_R8_(Type_4S)'],
  [/r8 lms/, 'Audi R8 LMS', 'Un V10 atmosférico de 5,2 litros en el centro, con hasta 585 caballos. El de carreras empuja solo por detrás.', 'mid', 'Audi_R8_(Type_4S)'],
  [/488 ?gt3/, 'Ferrari 488 GT3', 'Un V8 biturbo de 3,9 litros en el centro.', 'mid', 'Ferrari_488'],
  [/(650|mp4-? ?12c).*gt3/, 'McLaren 650S GT3 y 12C GT3', 'Un V8 biturbo de 3,8 litros en el centro, en un chasis de carbono.', 'mid', 'McLaren_MP4-12C'],
  [/gt-?r.*gt3/, 'Nissan GT-R GT3', 'Un V6 biturbo delante. El de carreras empuja solo por detrás, no a las cuatro.', 'front', 'Nissan_GT-R'],
  [/m6 gt3/, 'BMW M6 GT3', 'Un V8 biturbo delante, en un coche grande y largo.', 'front', 'BMW_M6'],
  [/sls.*gt3/, 'Mercedes SLS AMG GT3', 'Un V8 atmosférico de 6,2 litros delante, por detrás del eje.', 'front', 'Mercedes-Benz_SLS_AMG'],
  [/z4.*gt3/, 'BMW Z4 GT3', 'Un V8 atmosférico delante: es el motor del M3, no el del Z4 de calle.', 'front', 'Group_GT3'],
  'gt4',
  [/m4 ?gt4/, 'BMW M4 GT4', 'El seis cilindros en línea turbo de 3 litros del coche de calle, delante.', 'front', 'BMW_M4'],
  [/cayman.*gt4 ?(cs|club)/, 'Porsche Cayman GT4 Clubsport', 'Un bóxer atmosférico en el centro, y poca carga.', 'mid', 'Porsche_Cayman'],
  [/a110 gt4/, 'Alpine A110 GT4', 'Un cuatro cilindros turbo en el centro, en un coche muy ligero.', 'mid', 'Alpine_A110_(2017)'],
  [/maserati g(ran)?t.*gt4/, 'Maserati GranTurismo MC GT4', 'Un V8 atmosférico delante.', 'front', 'Maserati_GranTurismo'],
  '',
  [/mx-?5.*cup/, 'Mazda MX-5 Cup', 'Un 2 litros atmosférico delante, empujando por detrás, y muy poco peso.', 'front', 'Mazda_MX-5', 'Tiene poco motor: no pierdas velocidad de paso.'],
  [/m235i racing/, 'BMW M235i Racing', 'Un seis cilindros en línea turbo delante, empujando por detrás.', 'front', 'BMW_2_Series_(F22)'],
  [/tt ?cup/, 'Audi TT Cup', 'Un 2 litros turbo delante y tracción delantera.', 'fwd', 'Audi_TT'],
  [/488.*challenge/, 'Ferrari 488 Challenge', 'Un V8 biturbo de 3,9 litros en el centro.', 'mid', 'Ferrari_488'],
  [/huracan (st\b|super ?trofeo)/, 'Lamborghini Huracán Super Trofeo', 'Un V10 atmosférico de 5,2 litros en el centro.', 'mid', 'Lamborghini_Huracán'],
  [/camaro zl1|garage 56/, 'Camaro ZL1 del Garage 56', 'Es el NASCAR que corrió en Le Mans: un V8 atmosférico delante, 1.342 kilos y frenos de carbono.', 'front', 'https://www.nbcsports.com/motor-sports/news/specs-revealed-nascar-garage-56-camaro-24-hours-le-mans-next-gen', 'Pesa más que un GT3 y corre más en recta: gana ahí, y no en la frenada.'],
  [/praga/, 'Praga R1', 'Un cuatro cilindros turbo de 2 litros en el centro, con entre 330 y 390 caballos y solo 643 kilos.', 'lmp', 'Praga_R1'],
  'gt1',
  [/f1 gtr/, 'McLaren F1 GTR', 'Un V12 atmosférico BMW de 6 litros en el centro, con cambio de seis marchas.', 'mid', 'McLaren_F1_GTR', 'Casi no tiene ayudas.'],
  [/911 gt1/, 'Porsche 911 GT1', 'Un bóxer biturbo de 3,2 litros con unos 600 caballos. Aunque se llame 911, el motor va en el centro. Empezó en 1.050 kilos y el de 1998 bajó a 950.', 'mid', 'Porsche_911_GT1', 'El turbo tarda: pide el gas un poco antes.'],
  [/mc12/, 'Maserati MC12 GT1', 'Un V12 atmosférico de 6 litros en el centro, sobre un coche enorme: 5,14 metros de largo y 2,10 de ancho en el de calle.', 'mid', 'Maserati_MC12'],
  [/clk-? ?lm/, 'Mercedes CLK LM', 'Un V8 atmosférico de 5 litros en el centro, con unos 600 caballos y 940 kilos.', 'mid', 'Mercedes-Benz_CLK_LM'],
  [/r390/, 'Nissan R390 GT1', 'Un V8 biturbo de 3,5 litros en el centro y 1.098 kilos.', 'mid', 'Nissan_R390_GT1', 'El turbo tarda: pide el gas un poco antes.'],
  [/dbr9/, 'Aston Martin DBR9', 'Un V12 atmosférico de 6 litros delante, con 625 caballos y 1.170 kilos.', 'front', 'Aston_Martin_DBR9'],
  [/c5-? ?r\b/, 'Corvette C5-R', 'Un V8 atmosférico de 7 litros delante, con unos 610 caballos.', 'front', 'Chevrolet_Corvette_C5-R'],
  [/viper gts/, 'Viper GTS-R', 'Un V10 atmosférico de 8 litros delante, con entre 600 y 770 caballos y 1.150 kilos.', 'front', 'Chrysler_Viper_GTS-R'],
  [/saleen/, 'Saleen S7-R', 'Un V8 atmosférico de 7 litros en el centro.', 'mid', 'Saleen_S7R'],
  [/panoz.*gtr/, 'Panoz Esperante GTR-1', 'Un V8 atmosférico de 6 litros delante del piloto: el raro de los GT1.', 'front', 'Panoz_Esperante_GTR-1'],
  'groupc',
  [/787 ?b/, 'Mazda 787B', 'Un motor rotativo de cuatro rotores y 2,6 litros, sin turbo, en 830 kilos. Ganó Le Mans en 1991.', 'groupC', 'Mazda_787B', 'Empuja de forma muy lineal y pide vueltas.'],
  [/\b962/, 'Porsche 962C', 'Un bóxer turbo de seis cilindros en el centro, con suelo de efecto Venturi.', 'groupC', 'Porsche_962'],
  [/\bc9\b/, 'Sauber Mercedes C9', 'Un V8 biturbo de 5 litros en el centro, con entre 720 y 820 caballos y 905 kilos.', 'groupC', 'Sauber_C9'],
  [/r89c/, 'Nissan R89C', 'Un V8 biturbo de 3,5 litros en el centro.', 'groupC', 'Nissan_R89C'],
  '',
  [/911 (carrera )?rsr/, 'Porsche 911 Carrera RSR', 'Un bóxer atmosférico detrás del eje, sin ninguna ayuda.', 'rear', 'Porsche_911_(classic)'],
  [/917.?30/, 'Porsche 917/30', 'Un doce cilindros plano turbo de 5,4 litros en el centro.', 'groupC', 'Porsche_917'],
  [/\b917/, 'Porsche 917K', 'Un doce cilindros plano, de 4,5 a 5 litros, en el centro y con unos 820 kilos.', 'classic', 'Porsche_917'],
  [/\b908/, 'Porsche 908', 'Un ocho cilindros plano de 3 litros en el centro.', 'classic', 'Porsche_908'],
  [/935|moby/, 'Porsche 935/78', 'Un bóxer biturbo detrás, y cambio de cuatro marchas sin diferencial: las dos ruedas de atrás giran siempre a la vez.', 'rear', 'Porsche_935', 'Sin diferencial empuja recto al entrar, y el turbo llega tarde y de golpe.'],
  [/330 ?p4/, 'Ferrari 330 P4', 'Un V12 atmosférico en el centro, de los prototipos que ganaron en Daytona en 1967.', 'classic', 'Ferrari_P'],
  [/gt40/, 'Ford GT40', 'Un V8 en el centro. Los hubo de 4,2 a 7 litros.', 'classic', 'Ford_GT40'],
  [/\b155\b/, 'Alfa Romeo 155 V6 TI', 'Un V6 atmosférico de 2,5 litros que da 426 caballos a 11.500 vueltas, con tracción a las cuatro ruedas. Ganó el DTM en 1993.', 'awd', 'Alfa_Romeo_155', 'Llévalo siempre alto de vueltas.'],
  [/190.*evo/, 'Mercedes 190 E Evo II', 'Un cuatro cilindros atmosférico delante, empujando por detrás. Se hicieron 502 para poder correr el DTM.', 'front', 'Mercedes-Benz_190_E', 'Tiene poco motor: no pierdas velocidad de paso.'],
  [/e30/, 'BMW M3 E30', 'Un cuatro cilindros atmosférico delante, empujando por detrás. Nació para correr con turismos.', 'front', 'BMW_M3', 'Tiene poco motor: no pierdas velocidad de paso.'],
  [/f2004/, 'Ferrari F2004', 'Un V10 atmosférico de 3 litros con unos 865 caballos, en 605 kilos.', 'aeroF1', 'Ferrari_F2004'],
  [/f138/, 'Ferrari F138', 'Un V8 atmosférico de 2,4 litros limitado a 18.000 vueltas, con KERS, en 642 kilos.', 'aeroF1', 'Ferrari_F138'],
  [/sf-?15/, 'Ferrari SF15-T', 'Un V6 turbo híbrido de 1,6 litros, con unos 850 caballos y 702 kilos.', 'aeroF1', 'Ferrari_SF15-T', 'El eléctrico da mucho par desde abajo: gas con calma en lo lento.'],
  [/sf-?70/, 'Ferrari SF70H', 'Un V6 turbo híbrido de 1,6 litros, con entre 950 y 1.000 caballos y 728 kilos. Es el primero de los anchos: 2 metros.', 'aeroF1', 'Ferrari_SF70H'],
  [/312.?67/, 'Ferrari 312 de 1967', 'Un V12 atmosférico de 3 litros en el centro y sin alerones.', 'oldF1', 'Ferrari_312'],
  [/312 ?t/, 'Ferrari 312T', 'Un doce cilindros plano de 3 litros con unos 500 caballos, y el cambio colocado de través para juntar el peso.', 'oldF1', 'Ferrari_312T'],
  [/lotus 25/, 'Lotus 25', 'Un V8 de solo 1,5 litros en el centro. Fue el primer Fórmula 1 de chasis monocasco.', 'oldF1', 'Lotus_25', 'Con tan poco motor, la velocidad de paso lo es todo.'],
  [/lotus 49/, 'Lotus 49', 'El V8 Cosworth de 3 litros, con más de 420 caballos y 501 kilos.', 'oldF1', 'Lotus_49'],
  [/lotus 72/, 'Lotus 72', 'El V8 Cosworth de 3 litros, con entre 440 y 465 caballos.', 'oldF1', 'Lotus_72'],
  [/lotus 79/, 'Lotus 79', 'El V8 Cosworth de 3 litros, con unos 475 caballos y efecto suelo.', 'aeroF1', 'Lotus_79'],
  [/lotus 98/, 'Lotus 98T', 'Un V6 turbo de 1,5 litros, con entre 800 y 900 caballos en carrera y 540 kilos.', 'turboF1', 'Lotus_98T'],
  [/mp ?4-?.? ?4\b/, 'McLaren MP4/4', 'Un V6 turbo Honda de 1,5 litros con unos 675 caballos y 540 kilos.', 'turboF1', 'McLaren_MP4/4'],
  [/bt ?52/, 'Brabham BT52', 'Un cuatro cilindros turbo BMW de 1,5 litros en 540 kilos.', 'turboF1', 'Brabham_BT52'],
  [/bt ?49/, 'Brabham BT49', 'El V8 Cosworth de 3 litros en 580 kilos, con efecto suelo.', 'aeroF1', 'Brabham_BT49'],
  [/\bm23\b/, 'McLaren M23', 'El V8 Cosworth de 3 litros, con 465 caballos y 575 kilos.', 'oldF1', 'McLaren_M23'],
  [/\br25\b/, 'Renault R25', 'Un V10 atmosférico de 3 litros con más de 800 caballos, en 605 kilos.', 'aeroF1', 'Renault_R25'],
  [/\br26\b/, 'Renault R26', 'Un V8 atmosférico de 2,4 litros con unos 760 caballos, en 605 kilos.', 'aeroF1', 'Renault_R26'],
  [/250 ?f\b/, 'Maserati 250F', 'Un seis cilindros en línea de 2,5 litros delante del piloto. Después también lo hubo con doce.', 'classic', 'Maserati_250F'],
  'rally',
  [/fabia.*(rally ?2|r5)/, 'Škoda Fabia RS Rally2', 'Un 1.6 turbo con unos 289 caballos, tracción a las cuatro, cinco marchas y 1.230 kilos.', 'awd', 'Škoda_Fabia_RS_Rally2'],
  [/i20.*(rally ?2|r5)/, 'Hyundai i20 N Rally2', 'Un 1.6 turbo, tracción a las cuatro, cinco marchas y unos 1.210 kilos.', 'awd', 'Hyundai_i20_N_Rally2'],
  [/polo.*r5/, 'Volkswagen Polo GTI R5', 'Un 1.6 turbo colocado de través, con tracción a las cuatro. Está hecho para equipos cliente: es rápido sin ser difícil.', 'awd', 'Volkswagen_Polo_GTI_R5'],
  [/c3 (rally ?2|r5)/, 'Citroën C3 Rally2', 'Un 1.6 turbo con unos 282 caballos, tracción a las cuatro, cinco marchas y 1.230 kilos.', 'awd', 'Citroën_C3_R5'],
  [/yaris.*rally ?2/, 'Toyota GR Yaris Rally2', 'Un tres cilindros 1.6 turbo con unos 300 caballos, tracción a las cuatro y 1.230 kilos.', 'awd', 'Toyota_GR_Yaris_Rally2'],
  [/(puma|yaris|i20).*rally ?1/, 'Rally1: Puma, GR Yaris e i20 N', 'Un 1.6 turbo con unos 386 caballos, tracción a las cuatro y cinco marchas. Hasta 2024 sumaban un motor eléctrico de 100 kilovatios y pesaban 1.260 kilos.', 'awd', 'Toyota_GR_Yaris_Rally1'],
  [/208.*rally ?4/, 'Peugeot 208 Rally4', 'Un tres cilindros 1.2 turbo con 212 caballos, tracción delantera, cinco marchas y 1.080 kilos.', 'fwd', 'Peugeot_208_Rally4'],
  [/306.*(maxi|kit)/, 'Peugeot 306 Maxi', 'Un kit car: tracción delantera, sin turbo y pensado para el asfalto.', 'fwd', 'Peugeot_306'],
  [/fulvia/, 'Lancia Fulvia 1.6 HF', 'Un V4 muy estrecho de 1,6 litros, con entre 115 y 132 caballos y tracción delantera.', 'fwd', 'Lancia_Fulvia'],
  '',
  [/mini cooper ?s.*(19|rally|gr)/, 'Mini Cooper S', 'Un cuatro cilindros pequeño, tracción delantera y muy poco peso. Ganó el Rally de Montecarlo de 1964.', 'fwd', 'Mini', 'Con tan poco motor, no pierdas velocidad de paso.'],
  'rally',
  [/xsara/, 'Citroën Xsara WRC', 'Un 2 litros turbo con unos 315 caballos y mucho par, tracción a las cuatro, seis marchas y 1.230 kilos.', 'awd', 'Citroën_Xsara_WRC'],
  [/206.*wrc/, 'Peugeot 206 WRC', 'Un 2 litros turbo con tracción a las cuatro, en 1.230 kilos y con poca distancia entre ejes: 2,49 metros.', 'awd', 'Peugeot_206_WRC', 'Al ser corto gira muy rápido: gestos pequeños.'],
  [/polo.*wrc/, 'Volkswagen Polo R WRC', 'Un 1.6 turbo con tracción a las cuatro, seis marchas y 1.200 kilos.', 'awd', 'Volkswagen_Polo_R_WRC'],
  [/impreza/, 'Subaru Impreza', 'Un bóxer turbo de 2 litros, bajo y delante, con tracción a las cuatro.', 'awd', 'Subaru_Impreza'],
  [/celica/, 'Toyota Celica GT-Four', 'Un 2 litros turbo delante con tracción a las cuatro ruedas.', 'awd', 'Toyota_Celica', 'Pesa delante: coloca el coche antes de la curva.'],
  'groupb',
  [/delta s4/, 'Lancia Delta S4', 'Un 1,8 litros en el centro con compresor y turbo a la vez, tracción a las cuatro y desde 890 kilos. Rondaba los 500 caballos.', 'awd', 'Lancia_Delta_S4', 'Es corto y brutal: gas progresivo aunque tire de las cuatro.'],
  '',
  [/delta/, 'Lancia Delta de Grupo A', 'Un 2 litros turbo delante, colocado de través, con tracción a las cuatro.', 'awd', 'Lancia_Delta_Group_A', 'Pesa delante: frena con el coche ya girando.'],
  'groupb',
  [/\b037\b/, 'Lancia 037', 'Un 2 litros con compresor en el centro, tracción trasera y 960 kilos. El compresor responde al instante, sin esperar a un turbo.', 'rwdRally', 'Lancia_Rally_037'],
  '',
  [/stratos/, 'Lancia Stratos', 'Un V6 de 2,4 litros en el centro, tracción trasera, 880 kilos en Grupo 4 y solo 2,18 metros entre ejes.', 'rwdRally', 'Lancia_Stratos', 'Es cortísimo: gira de golpe y hay que cazarlo pronto.'],
  'groupb',
  [/quattro s1|s1 e2/, 'Audi Sport Quattro S1', 'Un cinco cilindros turbo de 2,1 litros delante, con tracción a las cuatro. El S1 E2 declaraba 480 caballos.', 'awd', 'Audi_Quattro', 'Lleva mucho peso delante: frena con el pie izquierdo para que gire.'],
  [/audi (sport )?quattro/, 'Audi Quattro', 'Un cinco cilindros turbo delante, con tracción permanente a las cuatro: el que cambió los rallies.', 'awd', 'Audi_Quattro', 'Lleva mucho peso delante: frena con el pie izquierdo para que gire.'],
  [/205.*(t16|turbo)/, 'Peugeot 205 Turbo 16', 'Un 1,8 litros turbo en el centro, con tracción a las cuatro.', 'awd', 'Peugeot_205_Turbo_16'],
  '',
  [/a110.*(gr|19|1[68]00)/, 'Alpine A110 clásico', 'Un cuatro cilindros detrás del eje, en un coche que empezó pesando 620 kilos y acabó con 180 caballos.', 'rear', 'Alpine_A110'],
  [/131.*abarth/, 'Fiat 131 Abarth', 'Un cuatro cilindros delante, empujando por detrás. Se hicieron 400 para poder correr.', 'rwdRally', 'Fiat_131'],
  [/124.*abarth/, 'Fiat 124 Abarth Rally', 'Un 1,8 litros delante, empujando por detrás. El de calle daba 128 caballos.', 'rwdRally', 'Fiat_124_Sport_Spider'],
  [/escort(?!.*cosw)/, 'Ford Escort Mk1', 'Un cuatro cilindros delante, empujando por detrás con eje rígido y ballestas.', 'rwdRally', 'Ford_Escort_(Europe)'],
]

export interface Car {
  name: string
  /** su categoría en CATEGORIES */
  cat?: string
  spec: string
  drive: string
  src: Source
}
const toCar = ([, name, spec, lay, page, own]: Row, cat?: string): Car => ({
  name,
  cat: cat || undefined,
  spec: `${name}. ${spec}`,
  drive: [own, LAY[lay]].filter(Boolean).join(' '),
  src: page.startsWith('http') ? { name: `Ficha del ${name}`, url: page } : { name: `Wikipedia, ${name}`, url: `https://en.wikipedia.org/wiki/${encodeURI(page)}` },
})
let cat = ''
const CARS = BOOK.flatMap((r) => (typeof r === 'string' ? ((cat = r), []) : [{ is: r[0], car: toCar(r, cat) }]))
export const GARAGE: Car[] = CARS.map((c) => c.car)

const flat = (text: string) => plain(text).replace(/_/g, ' ').replace(/\b9 11\b/g, '911')
// un GT3 RS o un 296 GTB son de calle: su ficha no es la del coche de carreras
const STREET = /gt[234] rs|\bgt[bs]\b/
/** La ficha del coche que se nombra, o undefined si no está. */
export const carOf = (text: string): Car | undefined => {
  const t = flat(text)
  return STREET.test(t) ? undefined : CARS.find((c) => c.is.test(t))?.car
}

const DRIVE = /como (se |lo |la )?(conduc|llev|pilot|frena)|(consejo|truco)s? (para|de|con)|como (voy|ir) (mas )?rapido con/
const SPEC = /(que|cual) (motor|traccion|potencia|cambio)|motor (tiene|lleva|es)|cuant[oa]s? (pesa|caballos|potencia|marchas|kilos|mide)|donde (lleva|tiene|va) el motor|como es\b|que es (el|un)\b|hablame|cuentame|explicame|ficha/
/** Lo que contesta el coach de un coche concreto: el que se nombra o, si se dice «mi coche», el que se lleva. */
export function carSaid(question: string, mine = ''): { text: string; source?: Source } | undefined {
  const q = flat(question).replace(/[¿?¡!.,]/g, '').trim()
  if (/\b(delante|detras|lider|quedan|voy a|gasolina|temperatura|dan(o|os|ado))\b/.test(q)) return undefined // eso es de la carrera de ahora
  if (/diferencia|compara/.test(q)) {
    const two = STREET.test(q) ? [] : CARS.filter((c) => c.is.test(q)).slice(0, 2).map((c) => c.car)
    if (two.length === 2) return { text: two.map((c) => `${c.name}: ${c.spec.slice(c.name.length + 2).match(/^.*?\.(?=\s|$)/)![0]}`).join(' '), source: two[0].src }
  }
  const drive = DRIVE.test(q)
  if (!drive && !SPEC.test(q)) return undefined
  const c = carOf(q) ?? (/\b(mi|este|el) coche\b/.test(q) ? carOf(mine) : undefined)
  return c && (drive ? { text: c.drive } : { text: c.spec, source: c.src })
}
