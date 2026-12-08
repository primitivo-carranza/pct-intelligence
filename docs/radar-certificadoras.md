# Radar de certificadoras e inspección industrial

## Destino y finalidad

Página: https://primitivo-carranza.github.io/pct-intelligence/certificadoras.html

Base: `data/certificadoras-feed.json`, schemaVersion 1, radar `pct-certificadoras`.

El módulo permite investigar entidades para un paquete de gestión de calidad y coordinación de certificaciones en proyectos EPC. Distingue calidad operativa, inspección independiente, certificación de productos y permisos de las autoridades. No supone una habilitación universal para certificar plantas completas.

## Fuentes y estados

- ZLS/BAuA: entidades ZÜS y ámbito documentado. La referencia inicial BAuA tiene fecha 01.04.2025; no afirmar vigencia actual a partir de la fecha de consulta.
- DAkkS y otros organismos nacionales de acreditación: tipo de evaluación, titular, sede, métodos y estado actual.
- NANDO: entidad notificada, número, legislación, productos y módulos. No trasladar un número entre filiales del mismo grupo.
- Documentos publicados por el titular: conservar fecha, inicio y fin expresos. No inferir vencimientos por el nombre del archivo.
- Web corporativa: servicios y contactos públicos. Marcar los servicios anunciados como declaración corporativa hasta comprobar su acreditación o autorización.

Campos de una organización: ID estable, nombre, entidad jurídica/canal comercial, grupo, país, ciudad, región, web, URL de contacto, categoría, especialidades, sectores, cobertura, estado y fecha de evidencia, fecha de consulta, límites y fuentes.

Campos de una entrada de cobertura: organización, esquema, titular, número, alcance, territorio, estado, fecha del documento, consulta, efecto y vencimiento cuando consten, fuente y observaciones. Las entradas pendientes no cuentan como acreditaciones confirmadas.

## Revisión mensual sugerida

1. Comprobar la edición vigente de las fuentes oficiales y si existen cambios de sociedad, suspensión, retirada o nueva autorización.
2. Revisar los candidatos con documentos de fecha final pasada y los alcances relevantes para una oferta en preparación.
3. Contrastar contactos con las páginas originales y registrar fuente y fecha en la copia privada. No comprobar direcciones por inferencia o combinaciones de nombres.
4. Incorporar nuevas organizaciones pertinentes sin duplicar sociedades ni convertir marcas en titulares de acreditación.
5. Conservar IDs, fechas históricas, fuentes y el historial de cambios. No borrar registros manuales ni inferir bajas por falta de resultados.
6. Publicar exclusivamente hechos públicos. Actualizar `generatedAt`, `reviews` y `nextReviewSuggested` después de la comprobación real.
7. Validar JSON, referencias entre IDs y ausencia de emails/contactos personales/notas comerciales en la base pública. Ejecutar `node tests/sync.test.cjs` antes de publicar para conservar la compatibilidad del portal.
8. Comprobar la publicación y distinguir guardado en repositorio, despliegue web y fecha de la investigación.

Cadencia sugerida no significa automatización activa. Solo anunciar una tarea activa tras crearla o actualizarla y verificar su estado. No modificar por defecto las tareas de construcción o IA/robótica.

## Seguimiento comercial privado

El formato importable es:

```json
{
  "schemaVersion": 1,
  "radar": "pct-certificadoras",
  "organizations": {
    "id-estable": {
      "priority": "A",
      "status": "Por contactar",
      "owner": "",
      "nextAction": "",
      "nextDate": "",
      "notes": "",
      "contacts": []
    }
  }
}
```

Un contacto contiene `name`, `role`, `email`, `phone` y `source`. Prioridades: A+, A y B. Estados: Identificada, Por contactar, Contactada, Reunión, Documentación recibida, Acuerdo y Pausada. También se permiten valores vacíos. Las fechas usan YYYY-MM-DD.

La importación conserva los campos existentes no vacíos y añade contactos que no estén registrados. Guarda copia previa local. Exportar antes de una actualización importante y para trasladar datos a otro dispositivo. El Excel es una copia de trabajo independiente; sus cambios no se sincronizan automáticamente con la web.

No publicar el archivo privado, emails, personas de contacto, precios, acuerdos o valoraciones comerciales. No contactar con terceros sin instrucción expresa del usuario.
