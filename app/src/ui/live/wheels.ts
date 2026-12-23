/** Las ruedas en el orden en que las dan todos los juegos. */
export const WHEEL_NAMES = ['Delantera izquierda', 'Delantera derecha', 'Trasera izquierda', 'Trasera derecha']

/** Goma que queda: verde, ámbar por debajo de 80 y rojo por debajo de 60. */
export const wearTone = (left?: number) => (left === undefined ? 'none' : left < 60 ? 'bad' : left < 80 ? 'worn' : 'good')
