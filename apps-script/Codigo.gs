/*********************************************************************
 *  ACADEMIA NINI · Google Apps Script (backend) · versión segura
 *  Última actualización: 02/12/2026
 *  ------------------------------------------------------------------
 *  Reemplaza TODO el código anterior del proyecto "Academia Nini".
 *
 *  Qué cambia respecto de la versión anterior:
 *   - Ya no se puede pedir ninguna hoja por URL (?sheet=...). Antes
 *     cualquiera con la URL podía bajar legajos, DNI y emails.
 *   - El login (legajo + DNI) viaja por POST, no en la URL.
 *     Devuelve una sesión ("token") de 6 horas.
 *   - Después de 5 intentos fallidos, ese legajo queda bloqueado 15 min.
 *   - El progreso y el guardado de notas usan el legajo de la sesión,
 *     no uno que mande el navegador: nadie puede ver ni cargar notas
 *     de otra persona.
 *   - Los certificados se verifican contra la planilla por su código.
 *   - Las estadísticas para el panel (statsRH) ya no están acá:
 *     las da el Apps Script de HRnini, detrás de su propio login.
 *   - El DNI nunca sale del servidor.
 *
 *  Instalación: ver apps-script/INSTRUCTIVO.md en el repo.
 *********************************************************************/

var ACA = {
  DURACION_SESION_SEG: 6 * 60 * 60,
  MAX_INTENTOS: 5,
  BLOQUEO_SEG: 15 * 60,
  ESTADOS_VALIDOS: ['Aprobado', 'No Aprobado', 'En curso']
};

// ─── GET: solo lo que es público ───────────────────────────────────
//   ?accion=cursos                    → catálogo de cursos
//   ?accion=verificar&codigo=NINI-... → valida un certificado
function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    if (p.accion === 'cursos')    return json_(cursosPublicos_());
    if (p.accion === 'verificar') return json_(verificarCertificado_(p.codigo));
    return json_({ ok: true, servicio: 'Academia Nini' });
  } catch (err) {
    return json_({ ok: false, error: 'Error del servidor' });
  }
}

// ─── POST: todo lo que es personal ─────────────────────────────────
//   { accion:'login', legajo, dni }
//   { accion:'logout', token }
//   { accion:'miProgreso', token }
//   { accion:'guardarAvance', token, idCurso, nota, estado }
function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var accion = body.accion || body.action || '';

    if (accion === 'login')  return json_(login_(body.legajo, body.dni));
    if (accion === 'logout') return json_(logout_(body.token));

    var ses = sesion_(body.token);
    if (!ses) return json_({ ok: false, error: 'Tu sesión venció. Volvé a ingresar.', code: 'AUTH' });

    if (accion === 'miProgreso')    return json_(miProgreso_(ses.legajo));
    if (accion === 'guardarAvance') return json_(guardarAvance_(ses, body));

    return json_({ ok: false, error: 'Acción no reconocida' });
  } catch (err) {
    return json_({ ok: false, error: 'Error del servidor' });
  }
}


// ─── Sesión ────────────────────────────────────────────────────────

function login_(legajo, dni) {
  var leg = normLeg_(legajo);
  var d = String(dni || '').replace(/\D/g, '');
  if (!leg || !d) return { ok: false, error: 'Completá legajo y DNI' };

  var cache = CacheService.getScriptCache();
  var claveFallos = 'fallos_' + leg;
  var fallos = Number(cache.get(claveFallos) || 0);
  if (fallos >= ACA.MAX_INTENTOS) {
    return { ok: false, error: 'Demasiados intentos. Probá de nuevo en 15 minutos.' };
  }

  var emp = null;
  var filas = getSheet_('Empleados');
  for (var i = 0; i < filas.length; i++) {
    var r = filas[i];
    if (normLeg_(r.Legajo) === leg &&
        String(r.DNI).replace(/\D/g, '') === d &&
        String(r.Activo).trim().toUpperCase() === 'SI') { emp = r; break; }
  }

  if (!emp) {
    cache.put(claveFallos, String(fallos + 1), ACA.BLOQUEO_SEG);
    Utilities.sleep(800);   // frena los intentos automáticos
    return { ok: false, error: 'Legajo o DNI incorrectos' };
  }
  cache.remove(claveFallos);

  var perfil = {
    legajo: normLeg_(emp.Legajo),
    nombre: String(emp.Nombre || '').trim(),
    sector: String(emp.Sector || '').trim(),
    sucursal: String(emp.Sucursal || '').trim()
  };
  var token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '');
  cache.put('tok_' + token, JSON.stringify(perfil), ACA.DURACION_SESION_SEG);
  return { ok: true, token: token, empleado: perfil };   // nunca devolvemos el DNI
}

function logout_(token) {
  if (token) CacheService.getScriptCache().remove('tok_' + token);
  return { ok: true };
}

function sesion_(token) {
  if (!token) return null;
  var v = CacheService.getScriptCache().get('tok_' + String(token));
  return v ? JSON.parse(v) : null;
}


// ─── Datos del empleado ────────────────────────────────────────────

function miProgreso_(legajo) {
  var caps = getSheet_('Capacitaciones').filter(function (r) { return normLeg_(r.Legajo) === legajo; });
  var cursos = getSheet_('Cursos');
  var certs = getSheet_('Certificados').filter(function (r) { return normLeg_(r.Legajo) === legajo; });

  var detalle = caps.map(function (c) {
    var curso = cursos.filter(function (k) { return k.ID_Curso === c.ID_Curso; })[0] || {};
    return {
      idCurso: c.ID_Curso, nombre: curso.Nombre, categoria: curso.Categoria,
      avance: c.Avance_pct, nota: c.Nota, estado: c.Estado
    };
  });

  var aprobados = caps.filter(function (c) { return c.Estado === 'Aprobado'; }).length;
  return {
    ok: true,
    aprobados: aprobados,
    nivel: nivelPorCursos_(aprobados),
    cursos: detalle,
    certificados: certs.map(function (c) {
      return { Codigo_Certificado: c.Codigo_Certificado, Curso: c.Curso, ID_Curso: c.ID_Curso, Fecha_Emision: fechaTxt_(c.Fecha_Emision) };
    })
  };
}

// Guarda el resultado de un curso para el legajo de la sesión.
function guardarAvance_(ses, b) {
  var idCurso = String(b.idCurso || '').trim();
  var curso = getSheet_('Cursos').filter(function (k) {
    return k.ID_Curso === idCurso && String(k.Activo).trim().toUpperCase() === 'SI';
  })[0];
  if (!curso) return { ok: false, error: 'Curso inexistente' };

  var estado = String(b.estado || '').trim();
  if (ACA.ESTADOS_VALIDOS.indexOf(estado) < 0) return { ok: false, error: 'Estado inválido' };

  var nota = (b.nota === '' || b.nota == null) ? '' : Number(b.nota);
  if (nota !== '' && (isNaN(nota) || nota < 0 || nota > 10)) return { ok: false, error: 'Nota inválida' };
  var avance = estado === 'En curso' ? Math.max(0, Math.min(100, Number(b.avance) || 0)) : 100;

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sh = SpreadsheetApp.getActive().getSheetByName('Capacitaciones');
    var data = sh.getDataRange().getValues();
    var h = data[0].map(function (x) { return String(x).trim(); });
    var c = {
      leg: h.indexOf('Legajo'), cur: h.indexOf('ID_Curso'), av: h.indexOf('Avance_pct'),
      no: h.indexOf('Nota'), ini: h.indexOf('Fecha_Inicio'), fin: h.indexOf('Fecha_Fin'),
      int: h.indexOf('Intentos'), est: h.indexOf('Estado')
    };
    var hoy = Utilities.formatDate(new Date(), 'GMT-3', 'dd/MM/yyyy');

    var fila = -1;
    for (var i = 1; i < data.length; i++) {
      if (normLeg_(data[i][c.leg]) === ses.legajo && String(data[i][c.cur]).trim() === idCurso) { fila = i; break; }
    }

    if (fila === -1) {
      var nueva = new Array(h.length).fill('');
      nueva[c.leg] = ses.legajo; nueva[c.cur] = idCurso; nueva[c.av] = avance;
      nueva[c.no] = nota; nueva[c.est] = estado; nueva[c.ini] = hoy;
      if (c.int >= 0) nueva[c.int] = estado === 'En curso' ? 0 : 1;
      if (estado === 'Aprobado') nueva[c.fin] = hoy;
      sh.appendRow(nueva);
    } else {
      var r = fila + 1, actual = data[fila];
      var yaAprobado = String(actual[c.est]).trim() === 'Aprobado';
      if (c.ini >= 0 && !actual[c.ini]) sh.getRange(r, c.ini + 1).setValue(hoy);
      if (c.int >= 0 && estado !== 'En curso') sh.getRange(r, c.int + 1).setValue((Number(actual[c.int]) || 0) + 1);

      if (yaAprobado) {
        // Un curso aprobado no vuelve atrás. Solo se guarda una nota mejor.
        if (estado === 'Aprobado' && nota !== '' && nota > (Number(actual[c.no]) || 0)) {
          sh.getRange(r, c.no + 1).setValue(nota);
        }
      } else {
        sh.getRange(r, c.av + 1).setValue(avance);
        if (nota !== '') sh.getRange(r, c.no + 1).setValue(nota);
        sh.getRange(r, c.est + 1).setValue(estado);
        if (estado === 'Aprobado') sh.getRange(r, c.fin + 1).setValue(hoy);
      }
    }

    var codigo = null;
    if (estado === 'Aprobado' || (fila !== -1 && String(data[fila][c.est]).trim() === 'Aprobado')) {
      codigo = generarCertificado_(ses, idCurso, curso.Nombre);
    }
    return { ok: true, certificado: codigo };
  } finally {
    lock.releaseLock();
  }
}

// Crea el certificado si no existe y devuelve su código.
function generarCertificado_(ses, idCurso, nombreCurso) {
  var sh = SpreadsheetApp.getActive().getSheetByName('Certificados');
  var data = sh.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (normLeg_(data[i][1]) === ses.legajo && String(data[i][3]).trim() === idCurso) return String(data[i][0]);
  }
  var nro = String(data.length).padStart(3, '0');
  var codigo = 'NINI-' + new Date().getFullYear() + '-' + ses.legajo + '-' + nro;
  var hoy = Utilities.formatDate(new Date(), 'GMT-3', 'dd/MM/yyyy');
  sh.appendRow([codigo, ses.legajo, ses.nombre, idCurso, nombreCurso || '', hoy]);
  return codigo;
}


// ─── Público ───────────────────────────────────────────────────────

function cursosPublicos_() {
  return getSheet_('Cursos')
    .filter(function (k) { return String(k.Activo).trim().toUpperCase() === 'SI'; })
    .map(function (k) {
      return { ID_Curso: k.ID_Curso, Nombre: k.Nombre, Categoria: k.Categoria, Descripcion: k.Descripcion,
               Duracion_min: k.Duracion_min, Modulos: k.Modulos, Ruta: k.Ruta };
    });
}

// Devuelve los datos impresos en el certificado, solo si el código existe.
function verificarCertificado_(codigo) {
  var cod = String(codigo || '').trim();
  if (!/^NINI-\d{4}-[\w-]+$/.test(cod)) return { ok: false, error: 'Código inválido' };
  var cert = getSheet_('Certificados').filter(function (c) { return String(c.Codigo_Certificado).trim() === cod; })[0];
  if (!cert) return { ok: false, error: 'Certificado no encontrado' };

  var cap = getSheet_('Capacitaciones').filter(function (c) {
    return normLeg_(c.Legajo) === normLeg_(cert.Legajo) && c.ID_Curso === cert.ID_Curso;
  })[0];
  return {
    ok: true,
    codigo: cod, legajo: normLeg_(cert.Legajo), nombre: cert.Nombre, curso: cert.Curso,
    fecha: fechaTxt_(cert.Fecha_Emision), nota: cap ? cap.Nota : ''
  };
}


// ─── Utilidades ────────────────────────────────────────────────────

function nivelPorCursos_(n) {
  if (n > 12) return { nombre: 'Diamante', icono: '💎' };
  if (n >= 8) return { nombre: 'Oro', icono: '🥇' };
  if (n >= 4) return { nombre: 'Plata', icono: '🥈' };
  if (n >= 1) return { nombre: 'Bronce', icono: '🥉' };
  return { nombre: 'Sin nivel', icono: '🎯' };
}

// "00847", "847" y 847 son el mismo legajo.
function normLeg_(v) {
  var s = String(v == null ? '' : v).trim().replace(/\.0+$/, '');
  var n = parseInt(s, 10);
  return isNaN(n) ? s : String(n);
}

// Las fechas se leen en la zona horaria de la planilla, para que coincidan con lo que se ve.
// La planilla de la Academia no tiene zona horaria cargada: en ese caso muestra las fechas en GMT.
function fechaTxt_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, SpreadsheetApp.getActive().getSpreadsheetTimeZone() || 'GMT', 'dd/MM/yyyy');
  return String(v || '');
}

// Convierte una hoja en lista de objetos {columna: valor}.
function getSheet_(nombre) {
  var sh = SpreadsheetApp.getActive().getSheetByName(nombre);
  if (!sh) return [];
  var data = sh.getDataRange().getValues();
  var headers = data[0].map(function (x) { return String(x).trim(); });
  return data.slice(1)
    .filter(function (row) { return row[0] !== ''; })
    .map(function (row) {
      var obj = {};
      headers.forEach(function (h, i) { obj[h] = row[i]; });
      return obj;
    });
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
