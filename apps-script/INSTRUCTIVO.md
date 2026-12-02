Cómo activar la Academia Nini segura. Última actualización: 02/12/2026.

# Activar la Academia Nini segura

## Qué cambia

**Antes:**
- La URL del Apps Script de la Academia está pública y acepta acceso anónimo. Cualquiera que la tuviera podía pedir `?sheet=Empleados` y bajarse los legajos, DNI y emails de todo el personal.
- Cualquiera podía cargar notas y aprobar cursos de otra persona. Solo hacía falta mandar un legajo.
- Cualquiera podía ver el progreso de otro legajo.
- El certificado se armaba con lo que venía en la URL, así que se podía inventar uno con cualquier nombre.
- El login mandaba el DNI dentro de la URL.

**Ahora:**
- No se puede pedir ninguna hoja por URL. Lo único público es el catálogo de cursos y la verificación de certificados por código.
- El login (legajo + DNI) viaja por POST y da una sesión de 6 horas. Después de 5 intentos fallidos, ese legajo queda bloqueado 15 minutos.
- El progreso y las notas siempre corresponden a la persona logueada.
- Un curso aprobado no vuelve atrás. Si se rehace, solo se guarda una nota mejor.
- El certificado muestra lo que está registrado en la planilla. Si el código no existe, no se muestra.
- El DNI nunca sale del servidor.
- Las estadísticas de la pestaña Academia del panel HRnini ahora las da el Apps Script de HRnini, con su login. Cada supervisor ve solo a su gente.

## Pasos (en este orden y en el mismo rato)

### 1. HRnini: estadísticas de la Academia
1. Abrí la planilla **Base Nini** → **Extensiones → Apps Script** (proyecto "Hr nini").
2. En el archivo **Seguridad**, reemplazá todo por el contenido nuevo de `apps-script/Seguridad.gs` del repo **hr-panel**.
3. Guardá con Ctrl+S.
4. Arriba, elegí la función **probarAcademia** y tocá ▶ **Ejecutar**. Google va a pedir permiso para leer la planilla Academia Nini: **Revisar permisos → tu cuenta → Permitir**.
5. **Implementar → Gestionar implementaciones →** lápiz ✏️ en la implementación del panel (`...6sKeQF4vGg/exec`) **→ Nueva versión → Implementar**.
6. En GitHub, subí el `index.html` nuevo al repo **hr-panel**.

### 2. Academia: backend
1. Abrí la planilla **Academia Nini** → **Extensiones → Apps Script** (proyecto "Academia Nini").
2. Borrá todo el código de **Código.gs** y pegá el contenido de `apps-script/Codigo.gs` de este repo.
3. Guardá con Ctrl+S.
4. **Implementar → Gestionar implementaciones** → buscá la que termina en `...Tu4ZD/exec` → lápiz ✏️ **→ Nueva versión → Implementar**. La URL no cambia.
5. Dejá **Ejecutar como: Yo** y **Quién tiene acceso: Cualquier usuario**. La protección ahora la dan el login y las reglas del código.

### 3. Academia: páginas (enseguida después del paso 2)
En GitHub, subí al repo **academia-nini-empleados** estos archivos, reemplazando los anteriores:
- `index.html`
- `certificado-academia-nini.html`
- los 6 `curso-*.html`
- la carpeta `apps-script` (queda como respaldo del código)

Entre el paso 2 y el 3, la Academia no deja ingresar. Por eso conviene hacerlos seguidos.

### 4. Cerrar las puertas viejas
1. En el proyecto "Academia Nini", **Gestionar implementaciones**: archivá todas las implementaciones que no sean la `...Tu4ZD/exec`.
2. Revisá el proyecto **"Proyecto sin título"** (creado el 04/06, el mismo día que la Academia). Si tiene implementaciones, archivalas.

## Cómo probar
1. Entrá a la Academia con un legajo y DNI de prueba: tiene que mostrar tus cursos.
2. Abrí la URL del Apps Script con `?sheet=Empleados` al final: tiene que responder solo `{"ok":true,"servicio":"Academia Nini"}`, sin datos.
3. Hacé un curso, aprobalo y descargá el certificado: el código tiene que coincidir con el de la hoja Certificados.
4. Cambiá una letra del código en la URL del certificado: tiene que decir "Certificado no válido".
5. En el panel HRnini, entrá con un supervisor a la pestaña Academia: tiene que ver solo a su gente.

## Lo que queda pendiente (no es urgente)
- La nota la sigue calculando el navegador. Una persona con conocimientos técnicos podría mandarse su propia nota con su propia sesión. Para evitarlo, las respuestas correctas tendrían que vivir en el servidor y no en cada curso.
- El ingreso es con legajo + DNI, y el DNI no es secreto. Más adelante se puede pedir que cada persona elija un PIN la primera vez que entra.
