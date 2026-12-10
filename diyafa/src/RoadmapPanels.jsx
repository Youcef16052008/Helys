import { useRef, useState } from 'react'
import { Field } from './ui.jsx'
import { Icon } from './icons.jsx'
import { useStore } from './store.jsx'
import { backupHealth, previewSnapshot } from './compliance.js'
import { hotelPayload } from './backup.js'
import { downloadJson, formatDate, roomTypeName, todayISO } from './utils.js'
import {
  computeConnectionLayers,
  decryptBackupPayload,
  encryptBackupPayload,
  formatBytes,
  generateRecoveryKey,
  isEncryptedBackup,
} from './p0Hardening.js'
import {
  buildOtaReconciliation,
  otaSyncHealth,
  previewGuestImport,
} from './p3Accelerators.js'
import PrintPreviewModal from './PrintPreviewModal.jsx'

const TXT = {
  fr: {
    healthTitle: 'Santé locale & État des connexions',
    healthSub: 'Vue claire des 4 couches réseau, de l’espace disque et de la synchronisation multi-postes.',
    layerApp: 'HELYS (Poste local)',
    layerAppNote: 'Base & interface prêtes — fonctionne 100 % hors Internet.',
    layerHub: 'Hub LAN SQLite V2',
    layerHubIdle: 'Mode autonome (non relié à un Hub)',
    layerHubOnline: 'Connecté · v{v}',
    layerHubOffline: 'Hors-ligne ({n} en attente)',
    layerLan: 'Réseau local (Wi-Fi hôtel)',
    layerLanOk: 'Disponible pour la liaison entre postes',
    layerLanWarn: 'Vérifiez le Wi-Fi local de l’hôtel',
    layerNet: 'Internet (OTA / e-mail uniquement)',
    layerNetOk: 'En ligne — utile seulement pour iCal / e-mails',
    layerNetOff: 'Hors Internet — réception, caisse et factures continuent normalement',
    deskLabel: 'Nom de ce poste (horodatage sync)',
    deskSave: 'Enregistrer le poste',
    lastSyncLbl: 'Dernière sync',
    never: 'jamais',
    queueLbl: 'File d’attente locale',
    diskLbl: 'Espace disque serveur',
    diskLow: 'Espace faible ! Libérez de la place.',
    diskUnknown: 'Testez le Hub V2 pour lire l’espace disque.',
    encTitle: 'Sauvegarde chiffrée (AES-256) & Bac à sable',
    encSub: 'Protégez vos copies USB par mot de passe ou clé de récupération, et testez toute restauration dans un bac à sable avant d’écraser la production.',
    encKeyLbl: 'Clé / mot de passe (min. 8 car.)',
    encGen: 'Générer une clé',
    encExport: 'Exporter chiffré',
    encImportBtn: 'Importer / Tester un fichier (.json)',
    encNeedPass: 'Saisissez la clé de déchiffrement puis cliquez à nouveau.',
    encBadPass: 'Clé incorrecte ou fichier endommagé.',
    encDone: 'Sauvegarde chiffrée téléchargée. Conservez bien la clé !',
    sandboxBtn: 'Tester en bac à sable',
    sandboxReady: 'Fichier prêt : {h} ({r} séjours · {g} clients). Testez-le en bac à sable ou restaurez directement.',
    restoreNow: 'Restaurer directement',
    printTestBtn: 'Page test imprimante (FR / AR)',
    seasonTitle: 'Calendrier des tarifs saisonniers & événements',
    seasonSub: 'Définissez manuellement les périodes (fêtes, haute saison, foires) validées par la direction. Aucune tarification automatique par IA.',
    seasonName: 'Libellé période',
    seasonFrom: 'Du',
    seasonTo: 'Au',
    seasonPct: 'Variation (%)',
    seasonType: 'Type de chambre',
    seasonAllTypes: 'Tous les types',
    seasonAdd: 'Valider la période',
    seasonEmpty: 'Aucune période saisonnière configurée.',
    seasonApproved: 'Validé par {by}',
    otaTitle: 'Suivi & rapprochement OTA / iCal',
    otaFreshOk: 'Synchronisation récente ({h} h)',
    otaStale: 'Disponibilité potentiellement périmée (dernière sync > 6 h ou jamais)',
    otaNoRooms: 'Aucune URL iCal configurée sur les chambres.',
    otaConflictsTitle: 'Conflits OTA à résoudre ({n})',
    otaKeepLocal: 'Garder HELYS',
    otaMarkDone: 'Marquer résolu',
    otaLogTitle: 'Dernières synchronisations',
    csvTitle: 'Import guidé depuis Excel / CSV',
    csvSub: 'Importez votre fichier clients (CSV séparé par ; ou ,) avec détection des doublons, protection contre les formules et aperçu avant validation.',
    csvLoadFile: 'Choisir un fichier .csv',
    csvPastePh: 'Ou collez ici : Prenom;Nom;Telephone;Nationalite;Piece\nKarim;Benali;0550112233;Algérienne;123456789',
    csvValid: 'Valides : {n}',
    csvDup: 'Doublons ignorés : {n}',
    csvErr: 'Erreurs : {n}',
    csvCommit: 'Importer {n} client(s) valides',
    csvDone: '{n} client(s) importés.',
  },
  en: {
    healthTitle: 'Local Health & Connection Status',
    healthSub: 'Clear view of all 4 network layers, server disk space, and multi-desk synchronization.',
    layerApp: 'HELYS (Local workstation)',
    layerAppNote: 'Local database & UI ready — works 100% offline.',
    layerHub: 'SQLite V2 LAN Hub',
    layerHubIdle: 'Standalone mode (not linked to a Hub)',
    layerHubOnline: 'Connected · v{v}',
    layerHubOffline: 'Offline ({n} queued)',
    layerLan: 'Hotel Wi-Fi / LAN',
    layerLanOk: 'Available for multi-desk sync',
    layerLanWarn: 'Check hotel local Wi-Fi',
    layerNet: 'Internet (OTA / email only)',
    layerNetOk: 'Online — only needed for iCal / emails',
    layerNetOff: 'No Internet — front desk, cash, and invoices keep working',
    deskLabel: 'This workstation name (sync stamp)',
    deskSave: 'Save name',
    lastSyncLbl: 'Last sync',
    never: 'never',
    queueLbl: 'Local sync queue',
    diskLbl: 'Hub disk space',
    diskLow: 'Low disk space! Free up storage.',
    diskUnknown: 'Test V2 Hub to read free disk space.',
    encTitle: 'Encrypted Backup (AES-256) & Test Sandbox',
    encSub: 'Protect USB backups with a passphrase or recovery key, and preview any restore in an isolated sandbox before replacing live hotel data.',
    encKeyLbl: 'Recovery key / passphrase (min. 8 chars)',
    encGen: 'Generate key',
    encExport: 'Export encrypted',
    encImportBtn: 'Import / Test backup (.json)',
    encNeedPass: 'Enter decryption key then click again.',
    encBadPass: 'Wrong key or corrupted file.',
    encDone: 'Encrypted backup downloaded. Store the key safely!',
    sandboxBtn: 'Test in sandbox',
    sandboxReady: 'File ready: {h} ({r} stays · {g} guests). Preview in sandbox or restore directly.',
    restoreNow: 'Restore directly',
    printTestBtn: 'Printer test page (FR / AR)',
    seasonTitle: 'Manual Seasonal & Event Rate Calendar',
    seasonSub: 'Configure holiday, high-season, or event periods approved by management. Zero automated AI pricing.',
    seasonName: 'Period name',
    seasonFrom: 'From',
    seasonTo: 'To',
    seasonPct: 'Adjustment (%)',
    seasonType: 'Room type',
    seasonAllTypes: 'All room types',
    seasonAdd: 'Approve period',
    seasonEmpty: 'No seasonal rate periods configured.',
    seasonApproved: 'Approved by {by}',
    otaTitle: 'OTA / iCal Sync Health & Reconciliation',
    otaFreshOk: 'Recent sync ({h}h ago)',
    otaStale: 'Availability may be stale (last sync > 6h or never)',
    otaNoRooms: 'No iCal URLs configured on rooms yet.',
    otaConflictsTitle: 'OTA conflicts to resolve ({n})',
    otaKeepLocal: 'Keep HELYS',
    otaMarkDone: 'Mark resolved',
    otaLogTitle: 'Recent sync runs',
    csvTitle: 'Guided CSV / Excel Guest Import',
    csvSub: 'Import guests from a CSV file (comma or semicolon) with duplicate detection, formula sanitization, and pre-import preview.',
    csvLoadFile: 'Choose .csv file',
    csvPastePh: 'Or paste here: FirstName,LastName,Phone,Nationality,ID\nKarim,Benali,0550112233,Algerian,123456789',
    csvValid: 'Valid: {n}',
    csvDup: 'Duplicates skipped: {n}',
    csvErr: 'Errors: {n}',
    csvCommit: 'Import {n} valid guest(s)',
    csvDone: '{n} guest(s) imported.',
  },
  ar: {
    healthTitle: 'الصحة المحلية وحالة الاتصالات',
    healthSub: 'عرض واضح لطبقات الشبكة الأربع ومساحة القرص والمزامنة بين الأجهزة.',
    layerApp: 'HELYS (الجهاز المحلي)',
    layerAppNote: 'قاعدة البيانات والواجهة جاهزتان — يعمل 100٪ دون إنترنت.',
    layerHub: 'خادم الشبكة المحلية SQLite V2',
    layerHubIdle: 'وضع مستقل (غير متصل بخادم)',
    layerHubOnline: 'متصل · v{v}',
    layerHubOffline: 'غير متصل ({n} بالانتظار)',
    layerLan: 'الشبكة المحلية (واي فاي الفندق)',
    layerLanOk: 'متاح لربط الأجهزة',
    layerLanWarn: 'تحقق من شبكة الفندق المحلية',
    layerNet: 'الإنترنت (الحجوزات الخارجية فقط)',
    layerNetOk: 'متصل — يُستخدم فقط لـ iCal والبريد',
    layerNetOff: 'دون إنترنت — الاستقبال والصندوق والفواتير تعمل بشكل طبيعي',
    deskLabel: 'اسم هذا الجهاز (توقيع المزامنة)',
    deskSave: 'حفظ الاسم',
    lastSyncLbl: 'آخر مزامنة',
    never: 'أبداً',
    queueLbl: 'قائمة الانتظار المحلية',
    diskLbl: 'مساحة القرص بالخادم',
    diskLow: 'مساحة منخفضة! يرجى تحرير القرص.',
    diskUnknown: 'اختبر Hub V2 لعرض مساحة القرص.',
    encTitle: 'نسخة احتياطية مشفرة (AES-256) وتجربة الاستعادة',
    encSub: 'احمِ نسخ USB بمفتاح استرجاع وجرّب أي استعادة في بيئة اختبار قبل استبدال بيانات الفندق.',
    encKeyLbl: 'مفتاح التشفير (8 أحرف على الأقل)',
    encGen: 'توليد مفتاح',
    encExport: 'تصدير مشفر',
    encImportBtn: 'استيراد / اختبار ملف (.json)',
    encNeedPass: 'أدخل مفتاح فك التشفير ثم أعد المحاولة.',
    encBadPass: 'مفتاح غير صحيح أو ملف تالف.',
    encDone: 'تم تنزيل النسخة المشفرة. احفظ المفتاح في مكان آمن!',
    sandboxBtn: 'اختبار في بيئة معزولة',
    sandboxReady: 'الملف جاهز: {h} ({r} حجوزات · {g} نزلاء).',
    restoreNow: 'استعادة مباشرة',
    printTestBtn: 'صفحة اختبار الطباعة (FR / AR)',
    seasonTitle: 'تقويم الأسعار الموسمية والمناسبات',
    seasonSub: 'أضف فترات الأسعار (أعياد، موسم عالٍ، معارض) يدوياً بموافقة الإدارة دون ذكاء اصطناعي.',
    seasonName: 'اسم الفترة',
    seasonFrom: 'من',
    seasonTo: 'إلى',
    seasonPct: 'التعديل (٪)',
    seasonType: 'نوع الغرفة',
    seasonAllTypes: 'كل الأنواع',
    seasonAdd: 'اعتماد الفترة',
    seasonEmpty: 'لا توجد فترات موسمية مسجّلة.',
    seasonApproved: 'معتمد من {by}',
    otaTitle: 'متابعة ومطابقة OTA / iCal',
    otaFreshOk: 'مزامنة حديثة ({h} س)',
    otaStale: 'التوفر قد يكون قديماً (أكثر من 6 ساعات)',
    otaNoRooms: 'لا توجد روابط iCal مهيأة للغرف.',
    otaConflictsTitle: 'تعارضات OTA للمعالجة ({n})',
    otaKeepLocal: 'الإبقاء على HELYS',
    otaMarkDone: 'تمت المعالجة',
    otaLogTitle: 'آخر عمليات المزامنة',
    csvTitle: 'استيراد موجّه من Excel / CSV',
    csvSub: 'استورد النزلاء من ملف CSV مع كشف التكرار وحماية الصيغ والمعاينة قبل الحفظ.',
    csvLoadFile: 'اختيار ملف .csv',
    csvPastePh: 'أو الصق هنا: Prenom;Nom;Telephone;Nationalite',
    csvValid: 'صالح: {n}',
    csvDup: 'مكرر متجاوز: {n}',
    csvErr: 'أخطاء: {n}',
    csvCommit: 'استيراد {n} نزيل صالح',
    csvDone: 'تم استيراد {n} نزيل.',
  },
}

function tr(lang, key, vars = {}) {
  const dict = TXT[lang] || TXT.fr
  let out = dict[key] || TXT.fr[key] || key
  for (const [k, v] of Object.entries(vars)) out = out.replace(`{${k}}`, String(v))
  return out
}

// ── 1. Local Health & 4-Layer Connection Card (#5, #7, #8, #9, #69) ───────
export function LocalHealthCard({ lang }) {
  const api = useStore()
  const { state, v2Hub } = api
  const [deskInput, setDeskInput] = useState(api.deviceName || '')
  const [browserOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true))
  const [nowMs] = useState(() => Date.now())

  const health = computeConnectionLayers({
    hubConnected: Boolean(v2Hub?.connected),
    hubOffline: Boolean(state.hubOffline),
    hubUrl: v2Hub?.url || '',
    browserOnline,
    pendingCount: state.pendingSyncCount || 0,
    lastSyncAt: state.lastSyncAt || v2Hub?.lastSyncAt || 0,
    lastSyncDevice: state.lastSyncDevice || v2Hub?.lastSyncDevice || api.deviceName,
    disk: state.hubDisk || v2Hub?.disk || null,
  })
  const bh = backupHealth(state, nowMs)

  const badgeCls = (st) => (st === 'ok' ? 'good' : st === 'warn' ? 'warn' : st === 'bad' ? 'bad' : 'info')

  const layerDescriptions = {
    app: { title: tr(lang, 'layerApp'), note: tr(lang, 'layerAppNote') },
    hub: {
      title: tr(lang, 'layerHub'),
      note: !v2Hub?.connected
        ? tr(lang, 'layerHubIdle')
        : state.hubOffline
          ? tr(lang, 'layerHubOffline', { n: state.pendingSyncCount || 0 })
          : tr(lang, 'layerHubOnline', { v: v2Hub.version ?? 1 }),
    },
    lan: {
      title: tr(lang, 'layerLan'),
      note: health.layers[2].status === 'ok' ? tr(lang, 'layerLanOk') : tr(lang, 'layerLanWarn'),
    },
    internet: {
      title: tr(lang, 'layerNet'),
      note: browserOnline ? tr(lang, 'layerNetOk') : tr(lang, 'layerNetOff'),
    },
  }

  return (
    <div className="card" style={{ marginTop: 14 }}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <div>
          <h3 style={{ margin: 0 }}>{tr(lang, 'healthTitle')}</h3>
          <p className="tiny muted" style={{ margin: '4px 0 0' }}>{tr(lang, 'healthSub')}</p>
        </div>
        <span className={`pill ${bh.status === 'ok' ? 'good' : bh.status === 'warn' ? 'warn' : 'bad'}`}>
          {bh.status === 'ok' ? 'Backup OK' : bh.status === 'warn' ? 'Backup > 24h' : 'Backup !'}
        </span>
      </div>

      <div className="fields-2" style={{ gap: 10, marginTop: 10 }}>
        {health.layers.map((layer) => {
          const desc = layerDescriptions[layer.id]
          return (
            <div
              key={layer.id}
              style={{
                border: '1px solid var(--border)',
                borderRadius: 10,
                padding: '10px 12px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 8,
              }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: 13 }}>{desc.title}</div>
                <div className="tiny muted" style={{ marginTop: 2 }}>{desc.note}</div>
              </div>
              <span className={`pill ${badgeCls(layer.status)}`}>{layer.status.toUpperCase()}</span>
            </div>
          )
        })}
      </div>

      <div className="fields-3" style={{ marginTop: 12, gap: 10, alignItems: 'end' }}>
        <Field label={tr(lang, 'deskLabel')}>
          <div className="row" style={{ gap: 6 }}>
            <input
              className="input"
              value={deskInput}
              onChange={(e) => setDeskInput(e.target.value)}
              placeholder="Poste Réception 1"
            />
            <button
              type="button"
              className="btn sm ghost"
              onClick={() => {
                api.setDeviceName(deskInput)
                api.toast('settingsSaved')
              }}
            >
              {tr(lang, 'deskSave')}
            </button>
          </div>
        </Field>
        <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '8px 10px' }}>
          <div className="tiny muted">{tr(lang, 'lastSyncLbl')}</div>
          <div style={{ fontWeight: 600, fontSize: 13, marginTop: 2 }}>
            {state.lastSyncAt ? new Date(state.lastSyncAt).toLocaleString(lang === 'ar' ? 'ar-DZ' : 'fr-FR') : tr(lang, 'never')}
          </div>
          <div className="tiny muted">{state.lastSyncDevice || api.deviceName} · {tr(lang, 'queueLbl')}: {state.pendingSyncCount || 0}</div>
        </div>
        <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '8px 10px' }}>
          <div className="tiny muted">{tr(lang, 'diskLbl')}</div>
          {health.disk ? (
            <>
              <div style={{ fontWeight: 600, fontSize: 13, marginTop: 2 }}>
                {formatBytes(health.disk.freeBytes)} / {formatBytes(health.disk.totalBytes)} ({health.disk.freePct}%)
              </div>
              {health.disk.lowDisk && <div className="tiny" style={{ color: 'var(--bad)', fontWeight: 700 }}>{tr(lang, 'diskLow')}</div>}
            </>
          ) : (
            <div className="tiny muted" style={{ marginTop: 4 }}>{tr(lang, 'diskUnknown')}</div>
          )}
        </div>
      </div>
    </div>
  )
}

// ── 2. Encrypted Backup, Sandbox Restore & Printer Test (#3, #4, #47) ─────
export function EncryptedBackupControls({ lang }) {
  const api = useStore()
  const { state } = api
  const [pass, setPass] = useState('')
  const [msg, setMsg] = useState('')
  const [staged, setStaged] = useState(null)
  const [printTestOpen, setPrintTestOpen] = useState(false)
  const fileRef = useRef(null)

  async function doEncryptedExport() {
    setMsg('')
    try {
      const key = pass.trim() || generateRecoveryKey()
      if (!pass.trim()) setPass(key)
      const env = await encryptBackupPayload(hotelPayload(state), key)
      downloadJson(`helys-encrypted-${todayISO()}.helys.json`, env)
      setMsg(tr(lang, 'encDone'))
    } catch {
      setMsg(tr(lang, 'encNeedPass'))
    }
  }

  async function onPickFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setMsg('')
    try {
      const parsed = JSON.parse(await file.text())
      if (isEncryptedBackup(parsed)) {
        if (!pass.trim()) {
          setMsg(tr(lang, 'encNeedPass'))
          return
        }
        const decrypted = await decryptBackupPayload(parsed, pass)
        setStaged(decrypted)
      } else if (parsed && Array.isArray(parsed.rooms)) {
        setStaged(parsed)
      } else {
        setMsg(tr(lang, 'encBadPass'))
      }
    } catch {
      setMsg(tr(lang, 'encBadPass'))
    }
  }

  const summary = staged ? previewSnapshot(staged) : null

  return (
    <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
      <h4 style={{ margin: '0 0 4px' }}>{tr(lang, 'encTitle')}</h4>
      <p className="tiny muted" style={{ margin: '0 0 10px' }}>{tr(lang, 'encSub')}</p>

      <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'end' }}>
        <div style={{ minWidth: 260, flex: 1 }}>
          <Field label={tr(lang, 'encKeyLbl')}>
            <input
              className="input"
              type="text"
              value={pass}
              onChange={(e) => setPass(e.target.value)}
              placeholder="HELYS-XXXX-XXXX-XXXX-XXXX"
            />
          </Field>
        </div>
        <button type="button" className="btn sm ghost" onClick={() => setPass(generateRecoveryKey())}>
          {tr(lang, 'encGen')}
        </button>
        <button type="button" className="btn sm gold" onClick={doEncryptedExport}>
          <Icon name="lock" size={14} /> {tr(lang, 'encExport')}
        </button>
        <button type="button" className="btn sm ghost" onClick={() => fileRef.current?.click()}>
          {tr(lang, 'encImportBtn')}
        </button>
        <button type="button" className="btn sm ghost" onClick={() => setPrintTestOpen(true)}>
          <Icon name="print" size={14} /> {tr(lang, 'printTestBtn')}
        </button>
        <input ref={fileRef} type="file" accept=".json" hidden onChange={onPickFile} />
      </div>

      {msg && <p className="tiny" style={{ marginTop: 8, fontWeight: 600 }}>{msg}</p>}

      {staged && summary && (
        <div className="folio-box" style={{ marginTop: 10 }}>
          <div className="tiny" style={{ marginBottom: 8 }}>
            {tr(lang, 'sandboxReady', { h: summary.hotelName || 'Hôtel', r: summary.reservations, g: summary.guests })}
          </div>
          <div className="row" style={{ gap: 8 }}>
            <button
              type="button"
              className="btn sm gold"
              onClick={() => {
                api.enterRestoreSandbox(staged)
                setStaged(null)
              }}
            >
              {tr(lang, 'sandboxBtn')}
            </button>
            <button
              type="button"
              className="btn sm ghost"
              onClick={() => {
                api.importData(staged)
                setStaged(null)
              }}
            >
              {tr(lang, 'restoreNow')}
            </button>
          </div>
        </div>
      )}

      {printTestOpen && (
        <PrintPreviewModal
          isTestPage
          title={tr(lang, 'printTestBtn')}
          lang={lang}
          hotelNameFr={state.settings?.hotelNameFr || 'HELYS Hotel'}
          hotelNameAr={state.settings?.hotelNameAr || 'فندق HELYS'}
          onClose={() => setPrintTestOpen(false)}
        />
      )}
    </div>
  )
}

// ── 3. Manual Seasonal & Event Rate Calendar (#93) ────────────────────────
export function SeasonalRatesCard({ lang }) {
  const api = useStore()
  const { state } = api
  const periods = state.ratePeriods || state.settings?.ratePeriods || []
  const [name, setName] = useState('')
  const [from, setFrom] = useState(state.today || todayISO())
  const [to, setTo] = useState(state.today || todayISO())
  const [pct, setPct] = useState('20')
  const [roomTypeId, setRoomTypeId] = useState('')

  function addPeriod() {
    if (!name.trim() || !from || !to || from > to) return
    api.upsertRatePeriod({ name: name.trim(), from, to, pct: Number(pct) || 0, roomTypeId })
    setName('')
    api.toast('settingsSaved')
  }

  return (
    <div className="card" style={{ marginTop: 14 }}>
      <h3 style={{ margin: '0 0 4px' }}>{tr(lang, 'seasonTitle')}</h3>
      <p className="tiny muted" style={{ margin: '0 0 12px' }}>{tr(lang, 'seasonSub')}</p>

      <div className="fields-3" style={{ gap: 8, alignItems: 'end' }}>
        <Field label={tr(lang, 'seasonName')}>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Aïd / Haute saison été" />
        </Field>
        <Field label={tr(lang, 'seasonFrom')}>
          <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label={tr(lang, 'seasonTo')}>
          <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <Field label={tr(lang, 'seasonPct')}>
          <input className="input" type="number" min="-50" max="300" value={pct} onChange={(e) => setPct(e.target.value)} />
        </Field>
        <Field label={tr(lang, 'seasonType')}>
          <select className="select" value={roomTypeId} onChange={(e) => setRoomTypeId(e.target.value)}>
            <option value="">{tr(lang, 'seasonAllTypes')}</option>
            {(state.roomTypes || []).filter((rt) => rt.id !== 'staff' && rt.id !== 'depot').map((rt) => (
              <option key={rt.id} value={rt.id}>{roomTypeName(rt, lang)}</option>
            ))}
          </select>
        </Field>
        <button type="button" className="btn gold" disabled={!name.trim() || from > to} onClick={addPeriod}>
          {tr(lang, 'seasonAdd')}
        </button>
      </div>

      {periods.length === 0 ? (
        <p className="tiny muted" style={{ marginTop: 10 }}>{tr(lang, 'seasonEmpty')}</p>
      ) : (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="table">
            <thead>
              <tr>
                <th>{tr(lang, 'seasonName')}</th>
                <th>{tr(lang, 'seasonFrom')} → {tr(lang, 'seasonTo')}</th>
                <th>{tr(lang, 'seasonType')}</th>
                <th className="right">{tr(lang, 'seasonPct')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {periods.map((p) => {
                const rt = p.roomTypeId ? api.typeById(p.roomTypeId) : null
                return (
                  <tr key={p.id}>
                    <td>
                      <b>{p.name}</b>
                      {p.approvedBy && <div className="tiny muted">{tr(lang, 'seasonApproved', { by: p.approvedBy })}</div>}
                    </td>
                    <td className="num">{formatDate(p.from, lang)} → {formatDate(p.to, lang)}</td>
                    <td>{rt ? roomTypeName(rt, lang) : tr(lang, 'seasonAllTypes')}</td>
                    <td className="right num">
                      <span className={`pill ${p.pct >= 0 ? 'warn' : 'good'}`}>{p.pct >= 0 ? `+${p.pct}%` : `${p.pct}%`}</span>
                    </td>
                    <td className="right">
                      <button type="button" className="btn sm ghost" onClick={() => api.deleteRatePeriod(p.id)}>
                        <Icon name="trash" size={14} />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// ── 4. OTA / iCal Health & Reconciliation (#79, #82, #85) ─────────────────
export function OtaReconciliationPanel({ lang }) {
  const api = useStore()
  const { state } = api
  const [nowMs] = useState(() => Date.now())
  const health = otaSyncHealth(state, nowMs)
  const recon = buildOtaReconciliation(state)

  return (
    <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <h4 style={{ margin: 0 }}>{tr(lang, 'otaTitle')}</h4>
        {health.configuredRooms === 0 ? (
          <span className="pill info">{tr(lang, 'otaNoRooms')}</span>
        ) : health.stale ? (
          <span className="pill warn">{tr(lang, 'otaStale')}</span>
        ) : (
          <span className="pill good">{tr(lang, 'otaFreshOk', { h: health.ageHours })}</span>
        )}
      </div>

      {recon.openConflicts.length > 0 && (
        <div className="folio-box" style={{ marginBottom: 10 }}>
          <div className="tiny" style={{ fontWeight: 700, marginBottom: 6 }}>
            {tr(lang, 'otaConflictsTitle', { n: recon.openConflicts.length })}
          </div>
          {recon.openConflicts.map((c) => (
            <div key={c.id} className="row" style={{ justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border)' }}>
              <div className="tiny">
                <b>Ch. {c.roomNumber}</b> · {c.summary} · {c.checkIn} → {c.checkOut}
              </div>
              <div className="row" style={{ gap: 6 }}>
                <button type="button" className="btn sm ghost" onClick={() => api.resolveOtaConflict(c.id, 'keep_local')}>
                  {tr(lang, 'otaKeepLocal')}
                </button>
                <button type="button" className="btn sm gold" onClick={() => api.resolveOtaConflict(c.id, 'resolved_manual')}>
                  {tr(lang, 'otaMarkDone')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {health.recentLogs.length > 0 && (
        <div>
          <div className="tiny muted" style={{ marginBottom: 4 }}>{tr(lang, 'otaLogTitle')}</div>
          {health.recentLogs.slice(0, 5).map((log) => (
            <div key={log.id} className="tiny muted" style={{ padding: '2px 0' }}>
              {new Date(log.at).toLocaleString(lang === 'ar' ? 'ar-DZ' : 'fr-FR')} · Ch. {log.roomNumber} · +{log.added} / ~{log.updated} / -{log.removed} / ⚠{log.conflicts}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ── 5. Guided CSV / Excel Import Card (#99) ───────────────────────────────
export function CsvImportCard({ lang }) {
  const api = useStore()
  const { state } = api
  const [raw, setRaw] = useState('')
  const [doneMsg, setDoneMsg] = useState('')
  const fileRef = useRef(null)

  const preview = raw.trim() ? previewGuestImport(raw, state.guests || []) : null

  async function onPickCsv(e) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setRaw(await f.text())
    setDoneMsg('')
  }

  function commitImport() {
    if (!preview) return
    const validGuests = preview.items.filter((x) => x.status === 'valid').map((x) => x.guest)
    if (!validGuests.length) return
    api.importGuestsBatch(validGuests)
    setDoneMsg(tr(lang, 'csvDone', { n: validGuests.length }))
    setRaw('')
  }

  return (
    <div className="card" style={{ marginTop: 14 }}>
      <h3 style={{ margin: '0 0 4px' }}>{tr(lang, 'csvTitle')}</h3>
      <p className="tiny muted" style={{ margin: '0 0 10px' }}>{tr(lang, 'csvSub')}</p>

      <div className="row" style={{ gap: 8, marginBottom: 8 }}>
        <button type="button" className="btn sm ghost" onClick={() => fileRef.current?.click()}>
          {tr(lang, 'csvLoadFile')}
        </button>
        <input ref={fileRef} type="file" accept=".csv,.txt,text/csv" hidden onChange={onPickCsv} />
        {doneMsg && <span className="pill good">{doneMsg}</span>}
      </div>

      <textarea
        className="input"
        rows={4}
        value={raw}
        onChange={(e) => { setRaw(e.target.value); setDoneMsg('') }}
        placeholder={tr(lang, 'csvPastePh')}
        style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }}
      />

      {preview && (
        <div style={{ marginTop: 10 }}>
          <div className="row" style={{ gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
            <span className="pill good">{tr(lang, 'csvValid', { n: preview.validCount })}</span>
            <span className="pill warn">{tr(lang, 'csvDup', { n: preview.duplicateCount })}</span>
            <span className="pill bad">{tr(lang, 'csvErr', { n: preview.errorCount })}</span>
            {preview.validCount > 0 && (
              <button type="button" className="btn sm gold" onClick={commitImport}>
                {tr(lang, 'csvCommit', { n: preview.validCount })}
              </button>
            )}
          </div>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Client</th>
                  <th>Tél.</th>
                  <th>Nationalité</th>
                  <th>Statut</th>
                </tr>
              </thead>
              <tbody>
                {preview.items.slice(0, 10).map((it) => (
                  <tr key={it.rowNo}>
                    <td className="num">{it.rowNo}</td>
                    <td>{`${it.guest.firstName} ${it.guest.lastName}`.trim() || '—'}</td>
                    <td className="num">{it.guest.phone || '—'}</td>
                    <td>{it.guest.nationality || '—'}</td>
                    <td>
                      <span className={`pill ${it.status === 'valid' ? 'good' : it.status === 'duplicate' ? 'warn' : 'bad'}`}>
                        {it.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
