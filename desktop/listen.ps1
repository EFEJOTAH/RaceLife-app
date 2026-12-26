# Dictado sin internet: pasa un WAV (16 kHz, 16 bits, mono) por el reconocedor de voz de Windows en español y escribe lo que oye.
# Se carga el dictado libre y además una gramática con las preguntas típicas del ingeniero: acierta mucho más con las primeras palabras.
param([Parameter(Mandatory)][string]$Wav)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Speech
$info = [System.Speech.Recognition.SpeechRecognitionEngine]::InstalledRecognizers() | Where-Object { $_.Culture.Name -like 'es*' } | Select-Object -First 1
if (-not $info) { [Console]::Error.WriteLine('SIN_RECONOCEDOR'); exit 3 }
$engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine($info)
try {
  $free = New-Object System.Speech.Recognition.DictationGrammar; $free.Name = 'libre'
  $engine.LoadGrammar($free)
  # empezar por una de estas palabras y seguir con lo que se quiera
  $starters = 'qué', 'cuál', 'cuánto', 'cuánta', 'cuántas', 'cuántos', 'cómo', 'a cuánto', 'dónde', 'por qué', 'dime', 'dame', 'tengo', 'llevo', 'estoy', 'hay', 'va', 'se', 'para cuántas', 'en qué', 'cuándo', 'quién', 'si', 'puedo', 'llego', 'me', 'y', 'ha'
  $gb = New-Object System.Speech.Recognition.GrammarBuilder
  $gb.Culture = $info.Culture
  $gb.Append((New-Object System.Speech.Recognition.Choices([string[]]$starters)))
  $gb.AppendDictation()
  $g1 = New-Object System.Speech.Recognition.Grammar($gb); $g1.Name = 'inicio'
  $engine.LoadGrammar($g1)
  $frases = 'qué compuesto llevo', 'qué compuesto tengo', 'cuánta gasolina me queda', 'para cuántas vueltas me llega la gasolina', 'cómo está el desgaste de las ruedas', 'cómo están las ruedas',
    'qué temperatura tienen las ruedas', 'qué presión tienen las ruedas', 'qué temperatura tienen los frenos', 'qué temperatura hace', 'cuál es la temperatura del asfalto', 'cuál es la temperatura del aire',
    'cómo está el clima', 'a cuánto está el de delante', 'a cuánto está el de detrás', 'se me acerca el de detrás', 'estoy alcanzando al de delante', 'qué hago mal', 'qué hago mal en esta vuelta', 'dónde pierdo tiempo',
    'qué debo mejorar', 'cuál fue mi última vuelta', 'cuál es mi mejor vuelta', 'cuántas vueltas llevo', 'cómo voy respecto a la referencia', 'cuántos trompos llevo', 'por qué trompeé', 'por qué bloqueé', 'por qué me he salido', 'por qué me salí', 'dónde me salgo más', 'cuántas veces me he salido', 'tengo que frenar antes',
    'tengo daños', 'cuál es el reparto de frenada', 'cómo voy en la curva uno', 'cómo voy en la curva dos', 'cómo voy en la curva tres', 'cómo voy en la curva cuatro', 'cómo voy en la curva cinco',
    'cómo voy en la curva seis', 'cómo voy en la curva siete', 'cómo voy en la curva ocho', 'cómo voy en la curva nueve', 'cómo voy en la curva diez', 'a qué velocidad voy', 'qué marcha llevo', 'cuáles son mis sectores',
    'cómo va la carrera', 'en qué posición voy', 'cuánto queda de carrera', 'cuántas vueltas quedan', 'a cuánto está el líder', 'cuánto me saca el de delante', 'cuánto le saco al de detrás', 'me pilla el de detrás',
    'cuándo pillo al de delante', 'qué ritmo llevo', 'quién tiene la vuelta rápida', 'cuándo tengo que parar', 'cuántas paradas me quedan', 'cuánta gasolina echo', 'llego a meta', 'si paro ahora dónde salgo',
    'ha parado el de delante', 'quién ha parado ya', 'qué gomas lleva el de delante', 'cuántas vueltas me aguantan las gomas', 'qué bandera hay', 'tengo alguna sanción', 'cómo voy de límites de pista', 'está lloviendo',
    'tengo tráfico', 'cuántos puestos he ganado', 'puedo hacer podio', 'puedo ganar', 'qué hago ahora', 'y el de detrás', 'y el de delante', 'y el líder',
    'repite'
  $g2 = New-Object System.Speech.Recognition.Grammar((New-Object System.Speech.Recognition.GrammarBuilder((New-Object System.Speech.Recognition.Choices([string[]]$frases))))); $g2.Name = 'frases'
  $engine.LoadGrammar($g2)
  $engine.SetInputToWaveFile($Wav)
  $r = $engine.Recognize([TimeSpan]::FromSeconds(15))
  if ($r) { [Console]::Out.Write($r.Text) }
} finally { $engine.Dispose() }
