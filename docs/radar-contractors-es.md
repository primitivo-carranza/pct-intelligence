# Directorio público de subcontratistas españoles

`contractors-es.html` añade una vista independiente para España. Conserva el estilo del directorio alemán y usa `contractors-core.js` únicamente para normalización de texto y exportación CSV. No modifica el comportamiento, los datos ni las claves locales alemanas.

La investigación está revisada a **08/12/2026**. El seguimiento mensual conjunto de España y Alemania está **activo el día 8 de cada mes, por la mañana (aproximadamente a las 08:00, Europe/Berlin)**, mediante una tarea externa con horario flexible. Esta página recarga el JSON publicado; no inicia por sí misma búsquedas, tareas periódicas ni mensajes. La fecha de investigación se actualiza sólo cuando hay una revisión real.

## Generación del feed

Ejecutar fuera del repositorio público, pasando la ubicación del maestro privado como argumento:

```sh
node scripts/export_contractors_es_public.cjs /ruta/privada/maestro-es.json data/contractors-es.json [feed-publico-anterior.json]
node tests/contractors-es.test.cjs
node tests/contractors.test.cjs
```

El adaptador no copia el maestro: construye una lista explícita de campos públicos. Publica identificación de la empresa, web, localización, especialidades, referencias documentales, relaciones asociativas y participaciones en ferias. Las referencias de proyecto publican nombre, año y URL; no transforman importes de grupo o UTE en capacidad individual.

Quedan fuera nombres de contactos, cargos, emails, teléfonos, prioridades, notas de PCT, evaluaciones comerciales, solvencia, alertas, agenda privada, investigación interna y documentos privados. Las notas públicas de ferias se generan desde textos fijos. El feed público no contiene funciones de importación privada ni seguimiento comercial.

La caché de lectura pública usa sólo `pct-contractors-es-public-v1`. No lee ni escribe claves privadas alemanas u otros módulos.

## Criterios de presentación

- La base pública incluye 46 empresas y 45 vínculos asociativos o de directorio. La relación personal AVE se excluye; AIER queda como directorio y afiliación por confirmar. Las denominaciones históricas o discordantes no se convierten en afiliación vigente.
- Las ferias incluyen 17 relaciones históricas de exposición comercial y 16 relaciones futuras por confirmar. Las 16 relaciones futuras corresponden a 12 ediciones con empresa explícitamente vinculada. El calendario general conserva los 14 eventos futuros: 13 con fechas publicadas y DS Industry sin fecha; incluye maintenance Dortmund e Hydrogen Technology Expo Hamburgo sin atribuirles empresas asistentes.
- Las ponencias, los patrocinios sin exposición acreditada y las ferias de empleo no se presentan como exposición comercial.
- Las relaciones de grupo, filial y sociedad mantienen la entidad publicada y su alcance de identidad. Las próximas ediciones no heredan stand ni pabellón. DS Industry 2028 sigue sin fecha publicada.
- El filtro de provincia admite varias localizaciones declaradas por empresa. Cero empresas en una provincia significa ausencia de ficha en esta edición, no ausencia de proveedores en ese territorio.

## Actualizaciones y confirmaciones futuras

El tercer argumento opcional es el feed público anterior. Su revisión se incrementa y se conserva el historial por fecha, copiando únicamente id, fecha, título y resumen públicos. Una nueva generación en la misma fecha reemplaza esa entrada del historial.

Para publicar una participación futura como confirmada deben concurrir `status="Confirmada"`, `is_exhibitor=true`, `confirmed_edition` igual a la edición del evento, `confirmation_source_url` HTTP(S) explícita de esa edición y fechas válidas. Revisar la fuente antes de cumplimentar esos campos. Una URL histórica ordinaria nunca satisface esa confirmación. Sólo entonces puede publicarse el stand de la próxima edición. La fecha visible de revisión se toma del feed, no permanece fija en el HTML.

## Publicación

Publicar únicamente los archivos de esta ampliación y el enlace añadido a `index.html`. Nunca añadir el maestro privado al repositorio: el flujo de Pages actual despliega el árbol de trabajo completo (`path: .`). Ejecutar ambas suites antes de publicar; el workflow existente valida el módulo alemán y no invoca todavía la suite ES.

El listado y las referencias documentales no acreditan solvencia, disponibilidad, habilitación global ni capacidad contractual actual. La precalificación y los datos comerciales se conservan en el entregable privado.
