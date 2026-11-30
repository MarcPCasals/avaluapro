# Informe semestral per a reunions familiars

A **Tutoria → Informes tutorials → Preparar informe semestral** es pot generar un document individual o un PDF conjunt de tot el grup. La descàrrega és un PDF A4 generat localment al navegador, d’una sola pàgina per alumne, amb una graella de notes d’uns 35 mm d’alçada i espai manuscrit al mateix full per a acords i quatre signatures (pares/tutors legals, alumne, tutor i cotutor).

Els textos extensos s’abreugen amb punts suspensius al PDF per respectar el límit d’una pàgina. El detall complet es conserva a la versió guardada. La graella inclou totes les notes, amb àrees, assignatures, codis de competència i qualificacions.

El botó de descàrrega conjunta és a la part superior, abans del selector individual. Els tutors es preomplen amb el propietari i els membres vinculats: s’utilitza el nom disponible o, si no consta, el correu del compte. El camp continua sent editable.

## Dades i revisió

- Notes de totes les competències del currículum tutorial, agrupades per àrees i assignatures. Es prioritzen les notes tutorials; la matèria vinculada utilitza l’última UT disponible fins al semestre seleccionat. Els antecedents no s’utilitzen com a notes del semestre.
- Percentatges A/B/C/D sobre competències amb aquestes qualificacions. NA, pendents i exempcions s’informen separadament. Una modificació sense nota no es converteix en D.
- Modificacions per competència i exempcions d’assignatura (el model vigent és per assignatura completa).
- Síntesi social descriptiva, amb tacte i sense categories ni recomptes de rebuig. Per defecte pot incloure noms de companys amb vincles positius; es poden ocultar. Es pot triar un moment sociomètric guardat o les relacions actuals disponibles, i substituir la síntesi per una valoració pròpia.
- El seguiment omet les categories amb zero registres i els estats de tasques amb zero casos. Si no hi ha seguiment per mostrar, el bloc desapareix. La valoració del tutor només es mostra si s’ha escrit i ocupa dues línies; l’espai recuperat amplia els acords manuscrits.
- Recomptes tutorials dins del període, distinció treball/comportament i fulls per acumulació. Els textos qualitatius només es publiquen al document si el tutor els selecciona.
- Constància de tasques de la classe vinculada i resums rebuts amb notes (aquests últims indiquen que el període és el del docent emissor). Assistència limitada a les classes vinculades disponibles.

La data de tall filtra seguiment i moments; no reconstrueix qualificacions antigues sobreescrites. Per recuperar una reunió anterior cal obrir la versió guardada. No es fa cap petició a serveis d’IA per redactar els textos.

## Versions i comparació

Cada guardat afegeix un document a `tutorialSemesterReports`, amb dades independents dels registres vius. IndexedDB (versió 18), còpies de seguretat, cua de sincronització i cotutoria inclouen aquesta col·lecció. No s’actualitzen versions anteriors quan canvien notes o registres. La supressió de l’alumne o classe elimina els informes corresponents.

Al segon semestre es tria l’últim tancament del primer semestre del mateix curs, alumne i tutoria; en absència de tancament es tria l’últim seguiment. Es mostren distribució, evolució de competències comparables, síntesis anteriors i acords escrits preparats. Les competències amb canvis de modificació o exempció no es tracten com una pujada/baixada ordinària.

Els acords manuscrits no s’incorporen automàticament a l’aplicació. Es poden deixar els acords preparats per escrit abans de guardar la versió.

## Validació segura

- `node --test tests/semester-report.test.js tests/semester-report-store.test.js`
- `npm run test:rules` (emulador)
- `npm run test:assistance-boundary`
- `npm run dev:assistance`, obrir només l’origen indicat amb `?semester-reports-demo`.

La demostració usa dades explícitament fictícies i versions només en memòria. La verificació autenticada amb dades reals correspon a Marc.


## Excel amb BE i BP

A **Tutoria → Avaluació tutorial → Importar totes les matèries** es pot carregar un `.xlsx` amb capçaleres d’assignatura, C1/C2… i BE/BP. L’importador reconeix capçaleres agrupades, parells de columnes, files BE/BP separades i llibres amb diversos fulls. Si no identifica la matèria, demana triar-la. Les correspondències d’alumnes són per nom; mai per posició de fila. Els casos no reconeguts requereixen correspondència o exclusió explícita abans de desar.

BE i BP s’emmagatzemen separadament. Si coincideixen, el PDF mostra només BE. Si difereixen, mostra BE/BP i marca la competència com a modificada. Les diferències amb BE diferent de D s’aturen perquè contradiuen el criteri indicat per Marc. Les parelles incompletes també s’avisen. Les estadístiques i el formatget utilitzen BE una sola vegada per competència.

La nova importació sincronitza les marques de modificació dels alumnes. Una reimportació amb BE=BP retira la marca derivada per a aquella competència. Les versions semestrals ja guardades no canvien; cal generar una versió nova per incorporar les notes noves. Les versions antigues que no tenien BP no la poden reconstruir.

La lectura del llibre té lloc al navegador del docent. Les proves automàtiques i visuals utilitzen llibres ficticis amb noms inventats.

### Plantilla descarregable

El mateix importador permet descarregar una plantilla `.xlsx` buida per a totes les àrees o per a una àrea concreta. Inclou àrees, assignatures, codis de competència i un parell de files BP/BE. Les tres capçaleres i la columna dels noms queden immobilitzades. No inclou noms, notes ni totals.

Cal enganxar el bloc de dades des d’**A4**, incloent-hi els noms i les files BP/BE, seguint l’ordre de les assignatures. Enganxar tot el grup amplia el full; el parell de files inicial només indica la disposició. Es conserven les tres capçaleres i s’exclouen els totals de l’origen. La plantilla general manté l’ordre Català, Castellà, Francès, Anglès, Matemàtiques, CFN, CHS, Tecnologia, Visual i Plàstica, Música i Educació Física; al final afegeix Projecte Integrador i Situació Global.

Comprovacions: `node --test tests/tutorial-balance-import.test.js tests/tutorial-balance-template.test.js`, descàrrega real al navegador d’assistència, relectura de la plantilla buida i importació d’una còpia emplenada amb dades fictícies.


### Exportació amb CATC1, CASTC1, FRC1…

També es reconeix la disposició amb codis compactes a la segona fila, cada competència en una columna d’etiquetes BP/BE i una columna adjacent de notes, i noms combinats verticalment. Els codis de competència determinen l’assignatura, sense confiar en títols generals que poden estar desplaçats. Els blocs finals «Totals BP» i «Totals BE» queden exclosos, tant per a les notes com per als recomptes; AvaluaPro recalcula els resultats a partir de les competències.

Quan els codis són una llista seguida d’una columna per competència però les dades ocupen dues columnes, l’associació es fa per l’ordre dels blocs BP/BE. Els títols de totals d’aquesta capçalera compactada no es fan servir com a límit físic de les dades.

Si el primer codi apareix a la mateixa columna que els noms, es demana confirmar si el primer bloc de notes correspon al codi de la seva columna o al primer codi de la fila. Sense aquesta confirmació no es permet importar: cal evitar desplaçar qualificacions entre competències. La validació es fa amb llibres ficticis amb noms inventats i totals de control que no s’han d’incorporar.
