import { expect, test } from 'vitest'
import { modelFor } from './carModels'

test.each([
  ['Porsche 911 GT3 RS (992)', 'calle'], ['Porsche 911 GT3 R', 'gt'], ['BMW M4 GT3', 'gt'], ['Ferrari 296 Challenge', 'gt'],
  ['Ferrari 499P', 'prototipo'], ['Ferrari F40', 'superdeportivo'], ['Ferrari SF-25', 'f1'], ['Dallara F3', 'formula'],
  ['Skoda Fabia RS Rally2', 'rally'], ['Lancia Delta HF Integrale', 'rally'], ['Ford Mustang GT', 'muscle'], ['Abarth 695', 'utilitario'],
  ['Honda Civic TCR', 'turismo'], ['Bugatti Chiron', 'hiperdeportivo'], ['Tony Kart 401', 'kart'], ['Coche desconocido', 'calle'],
])('%s → %s', (name, model) => expect(modelFor(name)).toBe(model))

test('la categoría no convierte un GT3 RS en coche de carreras', () => {
  expect(modelFor('Porsche 911 GT3 RS (992)', 'GT3')).toBe('calle')
  expect(modelFor('Modelo X', 'Rally')).toBe('rally')
})
