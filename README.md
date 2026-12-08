# PCT Intelligence · Engineering Resources

Aplicación estática publicada en https://primitivo-carranza.github.io/pct-intelligence/ .

## Datos y sincronización

`data/weekly-feed.json` contiene investigación pública compartida. `sync.js` valida y fusiona proyectos, señales, actores, empresas prospectadas, oportunidades, fuentes y revisiones al abrir la aplicación o volver a la pestaña. Configuración permite actualizar manualmente.

Los registros manuales siguen en localStorage (`pct-intelligence-v1`), no se publican ni se sustituyen. Los registros públicos usan identificadores estables y se actualizan sin duplicarse. Al eliminar uno se conserva una marca local para que no reaparezca en la próxima consulta. La importación JSON fusiona registros y conserva una copia previa local; exportar periódicamente la copia completa.

## Actualización por agente

Actualizar el feed en la rama main mediante GitHub autenticado; el flujo de Pages publica cada cambio. Conservar IDs, registros previos, fuentes, fechas y separación entre proyectos confirmados e hipótesis comerciales. Ejecutar `node tests/sync.test.cjs` antes de publicar. No incluir contactos personales, correos, precios internos, notas de solvencia o estrategias privadas en este repositorio público.

La revisión y el email se ejecutan desde la tarea programada de Codex/ChatGPT, no desde JavaScript del navegador. Su estado se confirma en la tarea; esta web no realiza envíos de correo.

## Carga inicial y límites

La base pública incluye cuatro proyectos de obra en Alemania y cinco señales contrastadas en páginas de promotores y comunicados de contratistas. Las fechas históricas se distinguen de la fecha de comprobación. No representa el histórico completo de PCT.

Los datos históricos privados se importan localmente en Configuración y nunca se suben al repositorio. Las oportunidades son hipótesis de investigación, no licitaciones abiertas ni contratos. Los actores pueden ser clientes, socios o competidores según alcance.

## Radar de certificadoras

`certificadoras.html` abre un módulo propio de calidad, inspección y certificación industrial. Lee `data/certificadoras-feed.json` sin mezclar organizaciones con los proyectos de obra ni con el radar tecnológico. La edición inicial reúne 23 organizaciones, sus fuentes, las evidencias de alcance y los puntos pendientes de verificación.

Una entrada de cobertura puede ser una autorización documentada, una declaración corporativa o una comprobación pendiente. Consultar siempre estado, entidad titular, fecha del documento y alcance. La fecha de consulta no renueva el certificado ni prueba el estado vivo de un registro.

El seguimiento privado se guarda con la clave `pct-certificadoras-crm-v1` del navegador. La importación/exportación JSON permite trasladar contactos y notas entre dispositivos. No se envían a GitHub ni se incluyen en el CSV público. La web no es un backend privado compartido.

La revisión mensual está definida como cadencia sugerida. Este módulo no crea una tarea programada ni envía correos. El botón Actualizar datos recarga el feed publicado. El procedimiento de actualización está en `docs/radar-certificadoras.md`.

## Observatorio de subcontratistas alemanes

`contractors.html` presenta la investigación pública de `data/contractors-de.json`, con filtros por Land, actividad y asociación. El intervalo objetivo es estrictamente superior a 10 M€ e inferior a 70 M€ por contrato propio de la sociedad. La inclusión no certifica capacidad actual, solvencia ni disponibilidad. Los alias y entidades pendientes no se cuentan como empresas en seguimiento.

Los contactos profesionales y las notas comerciales se conservan en el archivo privado de PCT y se importan mediante «Mis datos». No se incorporan al repositorio ni se transmiten al servidor. El navegador usa claves independientes `pct-contractors-de-private-v1` y `pct-contractors-de-notes-v1`; exportar una copia para trasladarlas entre equipos. Las revisiones públicas conservan los contactos importados y las notas por ID.

Cada revisión mantiene IDs, historial y trazabilidad de contactos, afiliaciones, certificados y referencias. La tarea mensual se administra en ChatGPT. La web no envía correos ni ejecuta búsquedas por sí sola. Las ferias distinguen expositor confirmado en una próxima edición de presencia histórica; no se atribuye una participación futura por repetición.

Validar con `node tests/contractors.test.cjs`. Mantener fuera del feed público contactos, emails, teléfonos, seguimientos, puntuaciones comerciales y documentos privados.

La exportación pública se genera desde el maestro privado con `node scripts/export_contractors_public.cjs maestro.json data/contractors-de.json`. El script solo admite campos públicos y rechaza emails o campos comerciales.
