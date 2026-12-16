// AI_MOCK=true 时使用的假模型：不需要 API Key 就能在本地把整个流程跑通
// 每次识别从下面几组里轮流返回一组
const SCENES = [
  {
    place: '厨房',
    objects: [
      { en: 'colander', zh: '沥水篮', category: '厨具', bbox: [120, 300, 560, 720], confidence: 0.92, alternatives: [] },
      { en: 'cutting board', zh: '砧板', category: '厨具', bbox: [560, 520, 960, 900], confidence: 0.55, alternatives: [{ en: 'chopping board', zh: '切菜板' }] }
    ]
  },
  {
    place: '浴室',
    objects: [{ en: 'faucet', zh: '水龙头', category: '家居用品', bbox: [300, 200, 700, 600], confidence: 0.88, alternatives: [] }]
  },
  {
    place: '超市',
    objects: [
      { en: 'soy sauce', zh: '酱油', category: '食材调料', bbox: [80, 100, 420, 880], confidence: 0.9, alternatives: [] },
      { en: 'vinegar', zh: '醋', category: '食材调料', bbox: [460, 120, 780, 880], confidence: 0.8, alternatives: [] },
      { en: 'shopping cart', zh: '购物车', category: '其他', bbox: [0, 600, 1000, 1000], confidence: 0.7, alternatives: [{ en: 'trolley', zh: '手推车' }] }
    ]
  }
];

const DETAILS = {
  colander: {
    zh: '沥水篮', phonetic: { us: '/ˈkɑːlən.dɚ/', uk: '/ˈkʌl.ən.dər/' },
    examples: [{ en: 'Could you pass me the colander?', zh: '能把沥水篮递给我吗？' }, { en: 'Drain the pasta in the colander.', zh: '把意面倒进沥水篮里沥干。' }],
    collocations: [{ en: 'drain in a colander', zh: '用沥水篮沥干' }, { en: 'rinse the rice in a colander', zh: '在沥水篮里淘米' }],
    confusables: { words: ['colander', 'strainer', 'sieve'], explanation: 'colander 是带脚的大沥水篮；strainer 一般带柄、网眼更细；sieve 是筛面粉用的细筛。' },
    usUk: null
  },
  faucet: {
    zh: '水龙头', phonetic: { us: '/ˈfɑː.sɪt/', uk: '/ˈfɔː.sɪt/' },
    examples: [{ en: "Don't forget to turn off the faucet.", zh: '别忘了关水龙头。' }, { en: 'The faucet keeps dripping.', zh: '水龙头一直在滴水。' }],
    collocations: [{ en: 'turn on the faucet', zh: '打开水龙头' }, { en: 'a leaky faucet', zh: '漏水的水龙头' }],
    confusables: null,
    usUk: { us: 'faucet', uk: 'tap', note: '美国人说 faucet，英国人说 tap；美国人说 tap water 也很常见。' }
  }
};

function genericDetail(en, zh) {
  return {
    zh: zh || '',
    phonetic: { us: '', uk: '' },
    examples: [{ en: `Where can I find the ${en}?`, zh: `${zh || '它'}在哪里？` }, { en: `We need a new ${en}.`, zh: `我们需要一个新的${zh || '这个'}。` }],
    collocations: [{ en: `a ${en}`, zh: zh || '' }],
    confusables: null,
    usUk: null
  };
}

function createMockAi() {
  let i = 0;
  return {
    async detect() { return JSON.parse(JSON.stringify(SCENES[i++ % SCENES.length])); },
    async detail(en, zh) { return Object.assign({ en }, DETAILS[en] || genericDetail(en, zh)); }
  };
}

module.exports = { createMockAi };
