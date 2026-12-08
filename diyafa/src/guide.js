export const GUIDE = {
  fr: [
    {
      id: 'hello',
      title: 'Bienvenue',
      steps: [
        'HELYS sert à gérer l’hôtel : chambres, clients, paiements, reçus et factures.',
        'Le menu est à gauche. Cliquez un nom pour changer de page.',
        'En haut : cloche (alertes du jour), recherche, date, sauvegarde, mode nuit, langue (FR / ع / EN).',
        'Rien à installer. Travaillez dans la fenêtre de droite.',
      ],
    },
    {
      id: 'start',
      title: 'Première fois : créer l’hôtel',
      steps: [
        'Au premier lancement, un assistant demande le nom de l’hôtel, les étoiles (1 à 5) et le nombre de chambres.',
        'Tapez la TVA de CET hôtel (n’importe quel chiffre, 0 si pas de TVA). Ce n’est pas 9 % pour tout le monde.',
        'Tapez la taxe de séjour (DA par personne et par nuit). 0 si vous n’en avez pas.',
        'Ajoutez le logo de l’hôtel. Il apparaîtra sur les reçus et les factures.',
        'Ensuite, tout se change dans Paramètres. On ne recrée pas l’hôtel à chaque visite.',
      ],
    },
    {
      id: 'login',
      title: 'Entrer dans HELYS',
      steps: [
        'Si vous voyez un écran vert « Entrer », cliquez le bouton or.',
        'L’administrateur peut créer des comptes dans Paramètres → Utilisateurs.',
        'Comptes de démonstration : admin, réception, restaurant, comptable. L’administrateur peut créer une Gouvernante pour le ménage.',
      ],
    },
    {
      id: 'dash',
      title: 'Tableau de bord',
      steps: [
        'Vous voyez l’occupation, les chambres libres, les arrivées et les départs du jour.',
        'La cloche en haut liste les réservations du jour, les check-in, les départs et les alertes. Cliquez une ligne pour ouvrir la page.',
        'Cliquez un chiffre : HELYS ouvre la page correspondante.',
        'Le bouton or « Nouvelle réservation » ouvre une fiche client.',
        'Le bouton Guide (cette page) et Paramètres sont aussi ici.',
      ],
    },
    {
      id: 'res',
      title: 'Réserver une chambre',
      steps: [
        'Cliquez « Nouvelle réservation » (tableau de bord, réception ou planning).',
        'Choisissez le client (ou créez-le), puis saisissez nom, prénom, téléphone, e-mail et dates d’arrivée et de départ. La réservation ne demande pas les renseignements de la fiche police.',
        'Indiquez le nombre d’adultes et d’enfants (le total est affiché), puis choisissez la chambre et les options opérationnelles du séjour.',
        'Après l’enregistrement, ouvrez la réservation et utilisez « Compléter la fiche police » pour saisir séparément les renseignements d’identité. Cette étape ne bloque pas la réservation.',
        'Le prix que vous tapez est TTC tout compris : chambre + TVA + taxe de séjour. HELYS en sort le HT — rien n’est ajouté par-dessus.',
        'Vous pouvez appliquer une remise (pourcentage ou montant) définie dans Paramètres.',
        'Enregistrez. Le séjour apparaît au planning et dans Réservations.',
        'Devis : imprimez un prix avant l’arrivée (ce n’est pas une facture). Déplacer / +1 nuit : sur la fiche séjour.',
      ],
    },
    {
      id: 'in',
      title: 'Arrivée du client',
      steps: [
        'Ouvrez Réception. La liste « Arrivées » montre qui vient aujourd’hui. Imprimez « Arrivées & départs » pour le ménage.',
        'Vérifiez les pièces d’identité. Si la fiche police n’a pas encore été remplie, ouvrez la réservation et cliquez « Compléter la fiche police ». Imprimez ensuite « Fiches police ».',
        'Cliquez « Arriver » pour le check-in. La chambre passe occupée.',
        'Check-in : bouton doré « Check-in » — le client arrive sans réservation.',
      ],
    },
    {
      id: 'pay',
      title: 'Encaisser, reçu et facture',
      steps: [
        'Ouvrez le séjour (Réception, Facturation, ou la liste des réservations).',
        'Dans le folio : ajoutez un paiement (espèces, carte / TPE, virement, chèque).',
        'Droit de timbre : au choix dans Paramètres (un %). Il s’ajoute sur la facture seulement si le paiement est en espèces — pas pour TPE ni chèque.',
        'Reçu = preuve d’un paiement (acompte ou encaissement). Numéro REC-année-xxxx.',
        'Facture = tout le séjour (nuits, extras, taxes, total).',
        'Deux endroits : dans le séjour, boutons Reçu / Facture — ou page Facturation, sur la ligne.',
        'Caisse : imprimez le jour, le mois ou l’année. Une dépense est fixe (salaires, loyer) ou variable (cuisine, réparations). Bénéfice = CA − dépenses.',
      ],
      tip: 'Le bouton Imprimer envoie seulement le reçu ou la facture à l’imprimante — pas le tableau de bord. Le logo imprimé est celui de l’hôtel.',
    },
    {
      id: 'out',
      title: 'Départ du client',
      steps: [
        'Réception → liste Départs.',
        'Vérifiez le solde. S’il reste à payer, encaissez d’abord.',
        'Cliquez « Partir ». La chambre passe à nettoyer.',
        'Imprimez la facture si le client la demande.',
      ],
    },
    {
      id: 'plan',
      title: 'Planning, chambres, groupes',
      steps: [
        'Planning : une ligne par chambre, les jours en colonnes. Choisissez un horizon de 7, 14 ou 30 jours; la largeur des colonnes s’adapte. Case vide = libre. Cliquez pour réserver.',
        'Utilisez les filtres par type, étage et disponibilité du jour pour réduire la liste des chambres.',
        'Recherchez un client, un numéro de chambre ou une référence; choisissez un résultat pour afficher la chambre et surligner la réservation.',
        'Glissez une option ou une réservation confirmée vers une case libre pour la déplacer. Tirez la poignée au bout de la barre pour raccourcir ou prolonger le séjour; HELYS vérifie les conflits avant l’enregistrement. Pour un client déjà en maison, glissez vers une autre chambre sur une date de son séjour.',
        'Les alertes signalent les chevauchements, les chambres hors service / maintenance et les arrivées et départs du jour.',
        'Pour un séjour de plusieurs nuits, saisissez l’arrivée et le départ dans « Disponibilité sur un séjour »; les chambres proposées sont libres pendant toute la période. Cliquez un numéro pour préremplir la réservation.',
        'Chambres : chaque départ crée une tâche de ménage. Attribuez-la dans le tableau; les arrivées du jour sont prioritaires. HELYS garde le nom et l’heure de la personne qui a terminé.',
        'Les chambres « dépôt » ou personnel ne se louent pas : elles n’apparaissent pas à la réservation.',
        'Groupes : plusieurs chambres, une facture société (nom + NIF).',
      ],
    },
    {
      id: 'maintenance',
      title: 'Pannes et maintenance',
      steps: [
        'Ouvrez Maintenance dans le menu Réception. Signalez la chambre ou une partie commune, le type de panne, la priorité et une description.',
        'Cochez « rendre la chambre indisponible » seulement si elle ne peut pas accueillir de client. Une chambre bloquée est retirée des réservations jusqu’à la réparation.',
        'Dans Paramètres → Équipe, créez un compte Technicien maintenance. La réception peut ensuite attribuer chaque demande.',
        'Le technicien commence la réparation, puis la marque réparée et ajoute un compte rendu. Une chambre inoccupée retourne au ménage; si un client y séjourne encore, la tâche est créée à son départ. Marquez-la prête avant la prochaine arrivée.'
      ],
    },
    {
      id: 'set',
      title: 'Paramètres de l’hôtel',
      steps: [
        'Nom, adresse, téléphone, étoiles, logo.',
        'TVA et taxe de séjour : les vôtres, pas des chiffres imposés.',
        'Remises : créez vos offres (ex. 10 %, client fidèle), puis appliquez-les sur un séjour.',
        'Tarifs des types de chambres, petit-déjeuner, arrivée tôt / départ tard.',
        'Seuls les administrateurs enregistrent ces changements.',
      ],
      tip: 'Sur le reçu, le client voit : Prix normal − Remise = Prix final.',
    },
    {
      id: 'save',
      title: 'Sauvegarde',
      steps: [
        'HELYS enregistre tout seul (point vert en haut).',
        'Cliquez aussi « Sauvegarder » en haut : un fichier se télécharge. Gardez-le.',
        'Pour restaurer : Paramètres → Sauvegarde → Importer ce fichier.',
      ],
    },
    {
      id: 'team',
      title: 'Équipe, langue, mode nuit',
      steps: [
        'Comptes de démonstration : admin, réception, restaurant, comptable. Créez une Gouvernante dans Paramètres pour attribuer les tâches de ménage.',
        'Bouton FR / ع / EN en haut à droite.',
        'Lune = mode nuit. Soleil = mode jour.',
      ],
    },
  ],
  ar: [
    {
      id: 'hello',
      title: 'مرحباً',
      steps: [
        'HELYS لإدارة الفندق: الغرف، النزلاء، الدفع، الوصولات والفواتير.',
        'القائمة على اليسار. اضغطوا اسماً لتغيير الصفحة.',
        'في الأعلى: الجرس (تنبيهات اليوم)، بحث، التاريخ، نسخة احتياطية، الوضع الليلي، اللغة.',
        'لا تثبيت. اعملوا في النافذة على اليمين.',
      ],
    },
    {
      id: 'start',
      title: 'أول مرة: إنشاء الفندق',
      steps: [
        'في البداية يطلب الاسم، النجوم (1 إلى 5) وعدد الغرف.',
        'اكتبوا ض.ق.م لهذا الفندق (أي رقم، 0 إن لم تكن). ليست 9٪ للجميع.',
        'اكتبوا رسم الإقامة (دج لكل شخص وليلة). 0 إن لم يكن.',
        'أضيفوا شعار الفندق. يظهر على الوصولات والفواتير.',
        'بعد ذلك كل شيء من الإعدادات. لا يُنشأ الفندق في كل زيارة.',
      ],
    },
    {
      id: 'login',
      title: 'الدخول',
      steps: [
        'إن ظهر شاشة خضراء «دخول»، اضغطوا الزر الذهبي.',
        'المدير ينشئ الحسابات من الإعدادات ← المستخدمون.',
        'حسابات التجربة: مدير، استقبال، مطعم، محاسب. يمكن للمدير إضافة حساب مدبرة المنزل للتنظيف.',
      ],
    },
    {
      id: 'dash',
      title: 'لوحة التحكم',
      steps: [
        'ترون الإشغال، الغرف الحرة، الوصول والمغادرة اليوم.',
        'الجرس في الأعلى يعرض حجوزات اليوم وتسجيل الوصول والمغادرة والتنبيهات. اضغطوا سطراً لفتح الصفحة.',
        'اضغطوا رقماً لفتح الصفحة المناسبة.',
        'الزر الذهبي «حجز جديد» يفتح بطاقة النزيل.',
        'دليل الفندق والإعدادات هنا أيضاً.',
      ],
    },
    {
      id: 'res',
      title: 'حجز غرفة',
      steps: [
        'اضغطوا «حجز جديد».',
        'اختاروا النزيل (أو أنشئوه)، ثم أدخلوا الاسم واللقب والهاتف والبريد وتاريخي الوصول والمغادرة. لا يطلب الحجز بيانات ورقة الشرطة.',
        'حدّدوا عدد البالغين والأطفال (يظهر المجموع)، ثم اختاروا الغرفة وخيارات الإقامة.',
        'بعد حفظ الحجز، افتحوه واضغطوا «استكمال ورقة الشرطة» لإدخال بيانات الهوية في استمارة منفصلة. لا تمنع هذه الخطوة حفظ الحجز.',
        'السعر الذي تكتبونه شامل للضريبة وكل شيء. HELYS تستخرج المبلغ دون ضريبة — لا يُضاف شيء فوقه.',
        'يمكن تطبيق تخفيض من الإعدادات.',
        'احفظوا. يظهر الحجز في التخطيط والحجوزات.',
      ],
    },
    {
      id: 'in',
      title: 'وصول النزيل',
      steps: [
        'افتحوا الاستقبال. قائمة الوصول لليوم.',
        'تحققوا من وثائق الهوية. إذا لم تُستكمل ورقة الشرطة، افتحوا الحجز واضغطوا «استكمال ورقة الشرطة»، ثم اطبعوا الأوراق المطلوبة.',
        'اضغطوا «وصول» لتسجيل الدخول. الغرفة تصبح مشغولة.',
        'بدون حجز: الزر الذهبي «وصول مباشر».',
      ],
    },
    {
      id: 'pay',
      title: 'القبض، الوصل والفاتورة',
      steps: [
        'افتحوا الإقامة.',
        'في الحساب أضيفوا دفعة (نقد، بطاقة / TPE، تحويل، شيك).',
        'حق الطابع اختياري في الإعدادات (نسبة). يُضاف على الفاتورة فقط عند الدفع نقداً — ليس لـ TPE ولا للشيك.',
        'الوصل = إثبات دفعة. الرقم REC-سنة-xxxx.',
        'الفاتورة = كل الإقامة.',
        'من الإقامة أو من صفحة الفوترة على السطر.',
        'الصندوق: اطبعوا اليوم أو الشهر أو السنة. المصروف ثابت (أجور، كراء) أو متغير (مطبخ، إصلاحات). الربح = رقم الأعمال − المصاريف.',
      ],
      tip: 'الطباعة ترسل الوصل أو الفاتورة فقط — ليس لوحة التحكم. الشعار المطبوع هو شعار الفندق.',
    },
    {
      id: 'out',
      title: 'مغادرة النزيل',
      steps: [
        'الاستقبال ← المغادرات.',
        'تحققوا من الرصيد. إن بقي مبلغ فاقبضوه أولاً.',
        'اضغطوا «مغادرة». الغرفة تصبح للتنظيف.',
        'اطبعوا الفاتورة إن طلبها النزيل.',
      ],
    },
    {
      id: 'plan',
      title: 'التخطيط والغرف والمجموعات',
      steps: [
        'التخطيط: سطر لكل غرفة والأيام في الأعمدة. اختاروا نطاق 7 أو 14 أو 30 يوماً؛ يتكيف عرض الأعمدة. الخانة الفارغة شاغرة، اضغطوا للحجز.',
        'استخدموا مرشحات النوع والطابق والتوفر في اليوم المحدد لتقليص قائمة الغرف.',
        'ابحثوا باسم النزيل أو رقم الغرفة أو المرجع؛ اختاروا نتيجة لإظهار الغرفة وتمييز الحجز في التخطيط.',
        'اسحبوا خياراً أو حجزاً مؤكداً إلى خانة شاغرة لنقله. اسحبوا المقبض عند نهاية الشريط لتقصير الإقامة أو تمديدها؛ يتحقق HELYS من التعارض قبل الحفظ. لنقل نزيل مقيم، اسحبوا الحجز إلى غرفة أخرى في أحد تواريخ إقامته.',
        'تنبّهكم الإشعارات إلى تداخل الحجوزات والغرف خارج الخدمة / الصيانة ووصول ومغادرة اليوم.',
        'لإقامة متعددة الليالي، أدخلوا الوصول والمغادرة في «التوفر خلال فترة الإقامة»؛ تعرض القائمة غرفاً شاغرة طوال الفترة. اضغطوا رقم الغرفة لملء الحجز مسبقاً.',
        'الغرف: تُنشأ مهمة تنظيف عند كل مغادرة. أسندوها من اللوحة، وأعطوا الأولوية لوصول اليوم. يحفظ HELYS اسم من أنهى التنظيف ووقته.',
        'غرف المستودع أو العمال لا تُؤجَّر.',
        'المجموعات: عدة غرف، فاتورة شركة واحدة.',
      ],
    },
    {
      id: 'maintenance',
      title: 'الأعطال والصيانة',
      steps: [
        'افتحوا الصيانة من القائمة. سجّلوا الغرفة أو المكان المشترك، نوع العطل، الأولوية والوصف.',
        'فعّلوا خيار حجب الغرفة فقط إذا كانت غير صالحة لاستقبال النزلاء. لا يمكن حجز الغرفة المحجوبة حتى الإصلاح.',
        'من الإعدادات ← الفريق، أنشئوا حساب فني الصيانة. يمكن للاستقبال إسناد كل بلاغ إليه.',
        'يبدأ الفني الإصلاح، ثم يحدّد البلاغ كمُصلح ويكتب تقريراً. تعود الغرفة الشاغرة إلى التنظيف؛ وإذا بقي فيها نزيل، تُنشأ مهمة التنظيف عند مغادرته. علّموها جاهزة قبل وصول النزيل التالي.'
      ],
    },
    {
      id: 'set',
      title: 'إعدادات الفندق',
      steps: [
        'الاسم، العنوان، الهاتف، النجوم، الشعار.',
        'ض.ق.م ورسم الإقامة خاصان بكم.',
        'التخفيضات: أنشئوا عروضكم ثم طبّقوها على إقامة.',
        'أسعار الأنواع والإفطار والوصول المبكر.',
        'المدير وحده يحفظ هذه التغييرات.',
      ],
      tip: 'على الوصل يرى النزيل: السعر العادي − التخفيض = السعر النهائي.',
    },
    {
      id: 'save',
      title: 'النسخة الاحتياطية',
      steps: [
        'HELYS تحفظ وحدها (نقطة خضراء في الأعلى).',
        'اضغطوا أيضاً «حفظ نسخة»: يُحمَّل ملف. احتفظوا به.',
        'للاسترجاع: الإعدادات ← النسخ ← استيراد الملف.',
      ],
    },
    {
      id: 'team',
      title: 'الفريق واللغة والليل',
      steps: [
        'حسابات التجربة: مدير، استقبال، مطعم، محاسب. أضيفوا مدبرة المنزل من الإعدادات لإسناد مهام التنظيف.',
        'FR / ع / EN في الأعلى.',
        'القمر = الليل. الشمس = النهار.',
      ],
    },
  ],
  en: [
    {
      id: 'hello',
      title: 'Welcome',
      steps: [
        'HELYS runs the hotel: rooms, guests, payments, receipts and invoices.',
        'The menu is on the left. Click a name to change page.',
        'At the top: bell (today’s alerts), search, date, backup, night mode, language (FR / AR / EN).',
        'Nothing to install. Work in the window on the right.',
      ],
    },
    {
      id: 'start',
      title: 'First time: create the hotel',
      steps: [
        'On first launch, enter the hotel name, stars (1 to 5) and room count.',
        'Type THIS hotel’s VAT (any number, 0 if none). It is not 9% for everyone.',
        'Type the city tax (DA per person per night). 0 if you have none.',
        'Add the hotel logo. It appears on receipts and invoices.',
        'Later, change everything in Settings. The hotel is not recreated on each visit.',
      ],
    },
    {
      id: 'login',
      title: 'Sign in',
      steps: [
        'If you see a green “Enter” screen, click the gold button.',
        'The admin can create accounts in Settings → Users.',
        'Demo accounts: admin, front desk, restaurant, accountant. Add a Housekeeping account in Settings to assign cleaning tasks.',
      ],
    },
    {
      id: 'dash',
      title: 'Dashboard',
      steps: [
        'You see occupancy, free rooms, today’s arrivals and departures.',
        'The bell at the top lists today’s bookings, check-ins, departures and alerts. Click a line to open the page.',
        'Click a figure: HELYS opens the matching page.',
        'The gold “New reservation” button opens a guest form.',
        'The Guide (this page) and Settings are here too.',
      ],
    },
    {
      id: 'res',
      title: 'Book a room',
      steps: [
        'Click “New reservation” (dashboard, front desk or planner).',
        'Choose the guest (or create one), then enter their name, phone, email and arrival/departure dates. Booking does not ask for police-form identity details.',
        'Enter adults and children separately (the total is shown), then choose the room and stay options.',
        'After saving, open the reservation and select “Complete police form” to enter identity details separately. This step does not block the booking.',
        'The price you type is all-inclusive (room + VAT + city tax). HELYS extracts the net — nothing is added on top.',
        'You can apply a discount defined in Settings.',
        'Save. The stay appears on the planner and in Reservations.',
      ],
    },
    {
      id: 'in',
      title: 'Guest arrival',
      steps: [
        'Open Front desk. The Arrivals list shows who comes today.',
        'Check identity documents. If the police form is not complete, open the reservation and select “Complete police form”, then print the required forms.',
        'Click Check-in. The room becomes occupied.',
        'Check-in: the gold “Check-in” button is for a guest arriving without a booking.',
      ],
    },
    {
      id: 'pay',
      title: 'Take payment, receipt and invoice',
      steps: [
        'Open the stay (Front desk, Billing, or Reservations).',
        'On the folio, add a payment (cash, card / TPE, transfer, cheque).',
        'Stamp duty is optional in Settings (a %). It is added on the invoice only for cash — not for TPE or cheque.',
        'Receipt = proof of a payment (deposit or collection). Number REC-year-xxxx.',
        'Invoice = the whole stay (nights, extras, taxes, total).',
        'Two places: stay buttons Receipt / Invoice — or Billing, on the row.',
        'Cash: print the day, month or year. An expense is fixed (wages, rent) or variable (kitchen, repairs). Profit = turnover − expenses.',
      ],
      tip: 'Print sends only the receipt or invoice to the printer — not the dashboard. The printed logo is the hotel’s.',
    },
    {
      id: 'out',
      title: 'Guest departure',
      steps: [
        'Front desk → Departures list.',
        'Check the balance. If money is still due, collect it first.',
        'Click Check-out. The room goes to housekeeping.',
        'Print the invoice if the guest asks.',
      ],
    },
    {
      id: 'plan',
      title: 'Planner, rooms, groups',
      steps: [
        'Planner: one row per room, days as columns. Choose a 7-, 14- or 30-day horizon; column widths adapt. Empty cell = free. Click to book.',
        'Filter the list by room type, floor and availability on the selected day.',
        'Search by guest, room number or reference; choose a result to show the room and highlight the reservation.',
        'Drag an option or confirmed reservation to a free cell to move it. Drag the handle at the bar end to shorten or extend the stay; HELYS checks for conflicts before saving. To move an in-house guest, drop the reservation on another room during one of its stay dates.',
        'Alerts call out overlapping bookings, rooms out of order / under maintenance, and today’s arrivals and departures.',
        'For a multi-night stay, enter arrival and departure under “Availability for a stay”. Results are rooms free for the entire period; click a room number to prefill the booking.',
        'Each check-out creates a cleaning task. Assign it on this board; arrivals today are prioritized. HELYS records who marked the room ready and when.',
        'Storage or staff rooms are not for sale: they do not appear when booking.',
        'Groups: several rooms, one company invoice (name + tax ID).',
      ],
    },
    {
      id: 'maintenance',
      title: 'Faults and maintenance',
      steps: [
        'Open Maintenance from the menu. Report the room or common area, fault type, priority and a description.',
        'Check “make this room unavailable” only when guests cannot use it. A blocked room is removed from booking until repaired.',
        'In Settings → Team, create a Maintenance technician account. Reception can then assign each request.',
        'The technician starts the repair, then marks it repaired and adds notes. An unoccupied room returns to housekeeping; if a guest is still staying there, cleaning is created at check-out. Mark the room ready before the next guest arrives.'
      ],
    },
    {
      id: 'set',
      title: 'Hotel settings',
      steps: [
        'Name, address, phone, stars, logo.',
        'VAT and city tax: yours, not fixed numbers.',
        'Discounts: create your offers, then apply them on a stay.',
        'Room-type rates, breakfast, early arrival / late departure.',
        'Only administrators save these changes.',
      ],
      tip: 'On the receipt the guest sees: Normal price − Discount = Final price.',
    },
    {
      id: 'save',
      title: 'Backup',
      steps: [
        'HELYS saves by itself (green dot at the top).',
        'Also click “Backup” at the top: a file downloads. Keep it.',
        'To restore: Settings → Backup → Import that file.',
      ],
    },
    {
      id: 'team',
      title: 'Team, language, night mode',
      steps: [
        'Demo accounts: admin, front desk, restaurant, accountant. Add a Housekeeping account in Settings to assign cleaning tasks.',
        'FR / AR / EN button at the top right.',
        'Moon = night mode. Sun = day mode.',
      ],
    },
  ],
}

export function guideSections(lang) {
  return GUIDE[lang] || GUIDE.fr
}
