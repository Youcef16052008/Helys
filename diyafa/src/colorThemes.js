export const DEFAULT_COLOR_THEME = 'lagoon'

export const COLOR_THEMES = [
  {
    id: 'lagoon',
    labelKey: 'paletteLagoon',
    swatches: ['#104456', '#087776', '#238F77', '#F0C75A'],
    light: {
      navy: '#15364A', navy2: '#1F566B', steel: '#397C91', sage: '#157A67', sand: '#E7C46B',
      green950: '#133847', green900: '#105C68', green850: '#146F76', green800: '#168378', green700: '#238F77', green600: '#4BA98C',
      gold: '#C48619', gold2: '#F3D47C', goldDark: '#8D5A08', btnGold: '#F0C75A', btnGoldInk: '#47330D',
      sideFrom: '#104456', sideTo: '#087776', sideActive: 'rgba(243, 212, 124, 0.18)',
      loginA: '#F4F8F5', loginB: '#E7F2ED', loginC: '#F2D995', loginGlow: 'rgba(56, 167, 134, 0.22)', loginGlow2: 'rgba(240, 199, 90, 0.25)',
      focusRing: 'rgba(22, 131, 120, 0.2)', mark: '#133847', markWord: '#157D76', logoPlate: '#133847',
    },
    dark: {
      navy: '#15364A', navy2: '#1F566B', steel: '#78B8A1', sage: '#4CC5A1', sand: '#E7C46B',
      green950: '#0C2935', green900: '#124B59', green850: '#165D68', green800: '#1B776F', green700: '#2EAA87', green600: '#4BA98C',
      gold: '#F1CE71', gold2: '#F8DF9B', goldDark: '#F3D47C', btnGold: '#F1C95D', btnGoldInk: '#183843',
      sideFrom: '#0C2B39', sideTo: '#104B4D', sideActive: 'rgba(241, 206, 113, 0.18)',
      loginA: '#153C49', loginB: '#175B5D', loginC: '#0D2631', loginGlow: 'rgba(56, 167, 134, 0.22)', loginGlow2: 'rgba(240, 199, 90, 0.14)',
      focusRing: 'rgba(75, 169, 140, 0.3)', mark: '#EEF8F4', markWord: '#F1CE71', logoPlate: '#0B2732',
    },
  },
  {
    id: 'ocean',
    labelKey: 'paletteOcean',
    swatches: ['#173A5A', '#1B6693', '#3C9EC0', '#F2C75C'],
    light: {
      navy: '#16324A', navy2: '#215B7C', steel: '#347D9C', sage: '#187C98', sand: '#E4C56F',
      green950: '#102C42', green900: '#175878', green850: '#1A6E93', green800: '#177F9D', green700: '#218BA8', green600: '#46A8BF',
      gold: '#A96F12', gold2: '#F0D17A', goldDark: '#7C5207', btnGold: '#F0C95E', btnGoldInk: '#3F310D',
      sideFrom: '#103754', sideTo: '#126D8D', sideActive: 'rgba(240, 201, 94, 0.2)',
      loginA: '#F1F7FA', loginB: '#E1EEF5', loginC: '#BAD8E7', loginGlow: 'rgba(56, 143, 180, 0.2)', loginGlow2: 'rgba(242, 201, 92, 0.24)',
      focusRing: 'rgba(24, 126, 159, 0.22)', mark: '#133C55', markWord: '#1A7898', logoPlate: '#12364F',
    },
    dark: {
      navy: '#16324A', navy2: '#215B7C', steel: '#78B8D2', sage: '#55C2D2', sand: '#F2D587',
      green950: '#0B2639', green900: '#123B56', green850: '#175474', green800: '#1A6B8B', green700: '#2A91AC', green600: '#52BBD0',
      gold: '#F1CB6B', gold2: '#F8E0A0', goldDark: '#F1CB6B', btnGold: '#F0C95E', btnGoldInk: '#17344A',
      sideFrom: '#0B263B', sideTo: '#104967', sideActive: 'rgba(241, 203, 107, 0.2)',
      loginA: '#163D5D', loginB: '#155B79', loginC: '#0D2631', loginGlow: 'rgba(70, 170, 201, 0.22)', loginGlow2: 'rgba(242, 201, 92, 0.14)',
      focusRing: 'rgba(74, 180, 205, 0.3)', mark: '#EAF7FC', markWord: '#F3D17C', logoPlate: '#092033',
    },
  },
  {
    id: 'forest',
    labelKey: 'paletteForest',
    swatches: ['#1E402A', '#337A47', '#58A96D', '#D6BE59'],
    light: {
      navy: '#183A28', navy2: '#2B6A3E', steel: '#4A8A59', sage: '#2C8D56', sand: '#DCCB65',
      green950: '#15331F', green900: '#225936', green850: '#2A6E40', green800: '#32834E', green700: '#3B935D', green600: '#60AD76',
      gold: '#8B6A11', gold2: '#E6D778', goldDark: '#725407', btnGold: '#E6CF62', btnGoldInk: '#3D350C',
      sideFrom: '#173A26', sideTo: '#2F7846', sideActive: 'rgba(230, 207, 98, 0.2)',
      loginA: '#F3F7EE', loginB: '#E4EFDF', loginC: '#D2E4C5', loginGlow: 'rgba(58, 145, 84, 0.2)', loginGlow2: 'rgba(218, 197, 92, 0.24)',
      focusRing: 'rgba(45, 133, 75, 0.22)', mark: '#153D25', markWord: '#277846', logoPlate: '#12351F',
    },
    dark: {
      navy: '#183A28', navy2: '#2B6A3E', steel: '#82C99A', sage: '#69D19A', sand: '#EAE18A',
      green950: '#0E2618', green900: '#163F29', green850: '#1F5636', green800: '#276D43', green700: '#36955C', green600: '#5DBB78',
      gold: '#E9D56B', gold2: '#F4E69D', goldDark: '#E9D56B', btnGold: '#EAD268', btnGoldInk: '#25351F',
      sideFrom: '#102A1C', sideTo: '#1E5233', sideActive: 'rgba(233, 213, 107, 0.2)',
      loginA: '#183F2B', loginB: '#28613D', loginC: '#102D38', loginGlow: 'rgba(76, 185, 112, 0.22)', loginGlow2: 'rgba(233, 213, 107, 0.14)',
      focusRing: 'rgba(105, 209, 154, 0.3)', mark: '#EAF8EE', markWord: '#E9D56B', logoPlate: '#0D2919',
    },
  },
  {
    id: 'sunset',
    labelKey: 'paletteSunset',
    swatches: ['#603125', '#A64E38', '#D27550', '#F2BE69'],
    light: {
      navy: '#4A2B25', navy2: '#823F30', steel: '#A65842', sage: '#AE553D', sand: '#EFC58B',
      green950: '#4A291F', green900: '#793B2D', green850: '#974B35', green800: '#AC5A3A', green700: '#BC6743', green600: '#D9825B',
      gold: '#A96A12', gold2: '#F0CF8E', goldDark: '#7F4B08', btnGold: '#F2C673', btnGoldInk: '#49320C',
      sideFrom: '#4D2D23', sideTo: '#A75035', sideActive: 'rgba(242, 198, 115, 0.2)',
      loginA: '#FBF5EF', loginB: '#F5E6D9', loginC: '#EFD0B8', loginGlow: 'rgba(204, 105, 68, 0.2)', loginGlow2: 'rgba(241, 184, 99, 0.24)',
      focusRing: 'rgba(174, 85, 61, 0.22)', mark: '#512D25', markWord: '#A64E38', logoPlate: '#4D2D23',
    },
    dark: {
      navy: '#4A2B25', navy2: '#823F30', steel: '#D69578', sage: '#E08B68', sand: '#F2C98B',
      green950: '#2B1A18', green900: '#45251F', green850: '#603126', green800: '#7B3D2D', green700: '#A4563C', green600: '#D17655',
      gold: '#F1CD73', gold2: '#F8DFA9', goldDark: '#F1CD73', btnGold: '#F2C673', btnGoldInk: '#402A21',
      sideFrom: '#2E1B19', sideTo: '#623329', sideActive: 'rgba(241, 205, 115, 0.2)',
      loginA: '#4A2A24', loginB: '#703A2E', loginC: '#102D38', loginGlow: 'rgba(217, 121, 85, 0.22)', loginGlow2: 'rgba(241, 184, 99, 0.14)',
      focusRing: 'rgba(224, 139, 104, 0.3)', mark: '#FFF2E9', markWord: '#F1CD73', logoPlate: '#2E1B19',
    },
  },
  {
    id: 'royal',
    labelKey: 'paletteRoyal',
    swatches: ['#302A50', '#4E4286', '#796BC0', '#D9BF72'],
    light: {
      navy: '#2F2A4B', navy2: '#50447E', steel: '#6B5AA3', sage: '#6958AF', sand: '#D6C8F0',
      green950: '#272340', green900: '#3A3269', green850: '#4A3E82', green800: '#5B4A9D', green700: '#6A59AF', green600: '#8B7BC8',
      gold: '#A77B25', gold2: '#E9D48C', goldDark: '#72500A', btnGold: '#E7C968', btnGoldInk: '#40330E',
      sideFrom: '#30294B', sideTo: '#5A4B93', sideActive: 'rgba(231, 201, 104, 0.2)',
      loginA: '#F5F3FA', loginB: '#EAE6F6', loginC: '#D6CFEE', loginGlow: 'rgba(103, 86, 175, 0.2)', loginGlow2: 'rgba(231, 201, 104, 0.22)',
      focusRing: 'rgba(105, 88, 175, 0.22)', mark: '#30294B', markWord: '#62519A', logoPlate: '#30294B',
    },
    dark: {
      navy: '#2F2A4B', navy2: '#50447E', steel: '#B2A7E0', sage: '#B2A0EF', sand: '#E8DAA0',
      green950: '#1B1633', green900: '#28204A', green850: '#382B63', green800: '#4B3A80', green700: '#6B5BB2', green600: '#9083D5',
      gold: '#EBD37B', gold2: '#F7E8AE', goldDark: '#EBD37B', btnGold: '#E9D17A', btnGoldInk: '#2D2A45',
      sideFrom: '#17142B', sideTo: '#342B5C', sideActive: 'rgba(235, 211, 123, 0.2)',
      loginA: '#29234A', loginB: '#493D7C', loginC: '#102D38', loginGlow: 'rgba(126, 111, 199, 0.22)', loginGlow2: 'rgba(235, 211, 123, 0.14)',
      focusRing: 'rgba(178, 160, 239, 0.3)', mark: '#F3F0FF', markWord: '#EBD37B', logoPlate: '#17142B',
    },
  },
  {
    id: 'burgundy',
    labelKey: 'paletteBurgundy',
    swatches: ['#452437', '#813951', '#B45470', '#E5C07C'],
    light: {
      navy: '#452936', navy2: '#773B51', steel: '#9B5269', sage: '#A44B66', sand: '#E7C0C9',
      green950: '#3B2630', green900: '#652F45', green850: '#7B3650', green800: '#91415D', green700: '#A34E68', green600: '#C36C83',
      gold: '#A87928', gold2: '#E8CC91', goldDark: '#71460B', btnGold: '#E8C777', btnGoldInk: '#44341B',
      sideFrom: '#452636', sideTo: '#8C405B', sideActive: 'rgba(232, 199, 119, 0.2)',
      loginA: '#FAF3F5', loginB: '#F1E2E8', loginC: '#E7C9D2', loginGlow: 'rgba(171, 77, 108, 0.2)', loginGlow2: 'rgba(232, 199, 119, 0.22)',
      focusRing: 'rgba(164, 75, 102, 0.22)', mark: '#452636', markWord: '#A34E68', logoPlate: '#452636',
    },
    dark: {
      navy: '#452936', navy2: '#773B51', steel: '#D99AAD', sage: '#D17F99', sand: '#F0D0A0',
      green950: '#251720', green900: '#3C2130', green850: '#51283A', green800: '#6D334A', green700: '#994763', green600: '#BF6D86',
      gold: '#EACF83', gold2: '#F8E4B3', goldDark: '#EACF83', btnGold: '#E8C777', btnGoldInk: '#3C2930',
      sideFrom: '#241620', sideTo: '#50263A', sideActive: 'rgba(234, 207, 131, 0.2)',
      loginA: '#3C2130', loginB: '#633248', loginC: '#102D38', loginGlow: 'rgba(193, 103, 134, 0.22)', loginGlow2: 'rgba(234, 207, 131, 0.14)',
      focusRing: 'rgba(209, 127, 153, 0.3)', mark: '#FFF1F4', markWord: '#EACF83', logoPlate: '#241620',
    },
  },
  {
    id: 'sahara',
    labelKey: 'paletteSahara',
    swatches: ['#49371F', '#80602C', '#B58A3F', '#E9C872'],
    light: {
      navy: '#3B3326', navy2: '#705526', steel: '#98753B', sage: '#876128', sand: '#E6CC84',
      green950: '#392C1B', green900: '#61451F', green850: '#775728', green800: '#8B6832', green700: '#A37B3D', green600: '#BD9A5D',
      gold: '#8D651A', gold2: '#E9D594', goldDark: '#6B4A0D', btnGold: '#E9C872', btnGoldInk: '#40300E',
      sideFrom: '#43351F', sideTo: '#8A672F', sideActive: 'rgba(233, 200, 114, 0.2)',
      loginA: '#F8F5EA', loginB: '#EFE7D2', loginC: '#E2D1A6', loginGlow: 'rgba(154, 115, 49, 0.2)', loginGlow2: 'rgba(233, 200, 114, 0.23)',
      focusRing: 'rgba(151, 109, 44, 0.23)', mark: '#43351F', markWord: '#8A672F', logoPlate: '#43351F',
    },
    dark: {
      navy: '#3B3326', navy2: '#705526', steel: '#C5A46A', sage: '#C5A05A', sand: '#EBD896',
      green950: '#241B10', green900: '#3F2D17', green850: '#563B1D', green800: '#6F4E25', green700: '#92703A', green600: '#B38D4C',
      gold: '#F0D17A', gold2: '#F7E4AF', goldDark: '#F0D17A', btnGold: '#E9C872', btnGoldInk: '#3B2D19',
      sideFrom: '#271D11', sideTo: '#523A1D', sideActive: 'rgba(240, 209, 122, 0.2)',
      loginA: '#46371F', loginB: '#71552A', loginC: '#102D38', loginGlow: 'rgba(190, 148, 72, 0.22)', loginGlow2: 'rgba(240, 209, 122, 0.14)',
      focusRing: 'rgba(197, 160, 90, 0.3)', mark: '#FFF7E5', markWord: '#F0D17A', logoPlate: '#271D11',
    },
  },
  {
    id: 'azure',
    labelKey: 'paletteAzure',
    swatches: ['#173658', '#1F6BA0', '#43A6D1', '#EFC85D'],
    light: {
      navy: '#1D3557', navy2: '#245B93', steel: '#367FAF', sage: '#2A84B7', sand: '#E9C36A',
      green950: '#112A4D', green900: '#1C4F86', green850: '#21639F', green800: '#2478B2', green700: '#2F89C0', green600: '#5AA8D0',
      gold: '#AA7413', gold2: '#F1D17C', goldDark: '#7C5207', btnGold: '#F0C75E', btnGoldInk: '#3F310D',
      sideFrom: '#173658', sideTo: '#1F6BA0', sideActive: 'rgba(240, 199, 94, 0.2)',
      loginA: '#F0F6FB', loginB: '#DFECF7', loginC: '#C1DDF0', loginGlow: 'rgba(47, 137, 192, 0.2)', loginGlow2: 'rgba(240, 199, 94, 0.23)',
      focusRing: 'rgba(47, 137, 192, 0.22)', mark: '#173658', markWord: '#2478B2', logoPlate: '#173658',
    },
    dark: {
      navy: '#1D3557', navy2: '#245B93', steel: '#8CC7E5', sage: '#72C6E8', sand: '#F2D58A',
      green950: '#0C1E36', green900: '#12375E', green850: '#184A77', green800: '#1C5F91', green700: '#2B85B6', green600: '#5AADD2',
      gold: '#F1CC6D', gold2: '#F8E1A2', goldDark: '#F1CC6D', btnGold: '#F0C75E', btnGoldInk: '#17344A',
      sideFrom: '#0B2138', sideTo: '#124A76', sideActive: 'rgba(241, 204, 109, 0.2)',
      loginA: '#15385C', loginB: '#1E5E8D', loginC: '#102D38', loginGlow: 'rgba(67, 166, 209, 0.22)', loginGlow2: 'rgba(241, 204, 109, 0.14)',
      focusRing: 'rgba(114, 198, 232, 0.3)', mark: '#E9F6FD', markWord: '#F1CC6D', logoPlate: '#0B2138',
    },
  },
]

const byId = new Map(COLOR_THEMES.map((theme) => [theme.id, theme]))
let lastApplied = ''

export function normalizeColorTheme(id) {
  return byId.has(id) ? id : DEFAULT_COLOR_THEME
}

export function applyColorTheme(id, mode = 'light') {
  const selectedId = normalizeColorTheme(id)
  const selectedMode = mode === 'dark' ? 'dark' : 'light'
  const palette = byId.get(selectedId)
  const colors = palette[selectedMode]
  try {
    const root = document.documentElement
    root.setAttribute('data-palette', selectedId)
    const key = `${selectedId}:${selectedMode}`
    if (lastApplied === key) return selectedId
    for (const [name, value] of Object.entries(colors)) {
      const cssName = name
        .replace(/([a-z])([0-9])/gi, '$1-$2')
        .replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)
      root.style.setProperty(`--${cssName}`, value)
    }
    lastApplied = key
  } catch { /* document unavailable outside the app */ }
  return selectedId
}
