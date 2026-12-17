// 真实模型：复用小程序云函数里的提示词和 OpenAI 兼容接口调用
const LIB = '../../cloudfunctions/api/lib/';
const aiLib = require(LIB + 'ai');
const { detectPrompt, detailPrompt } = require(LIB + 'prompts');

function createRealAi() {
  return {
    async detect({ base64, mime }) {
      return aiLib.chatJson({
        model: aiLib.config().visionModel,
        timeoutMs: 25000,
        messages: [{
          role: 'user',
          content: [
            { type: 'image_url', image_url: { url: `data:${mime};base64,${base64}` } },
            { type: 'text', text: detectPrompt() }
          ]
        }]
      });
    },
    async detail(en, zh) {
      return aiLib.chatJson({ model: aiLib.config().textModel, messages: [{ role: 'user', content: detailPrompt(en, zh) }] });
    }
  };
}

module.exports = { createRealAi, hasApiKey: () => !!aiLib.config().apiKey };
