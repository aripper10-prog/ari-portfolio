export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
  }

  try {
    const { mode = 'search', query, works } = req.body;
    if (!Array.isArray(works)) {
      return res.status(400).json({ error: 'Invalid works payload' });
    }

    // モードA：初期読み込み時に全作品の雰囲気キーワード辞書を一括生成
    if (mode === 'index') {
      const prompt = `あなたは音楽・映像ポートフォリオのタグ付けAIです。
以下の作品リストそれぞれについて、タイトル・担当タグ・概要欄から推測される「雰囲気・曲調・ジャンル・感情・シチュエーション」を表す日本語の検索用キーワードを、1作品あたり10〜15個生成してください。
類義語や表記ゆれ（例：ダーク, 暗い, 重厚, 激しい, ロック, ラウド, 疾走感, 明るい, 元気, ポップ, かわいい, 切ない, エモい, 泣ける, サイバー, クール, おしゃれ, 爽やか, 幻想的, 和風, バラード 等）を幅広く含めること。

【作品リスト】
${JSON.stringify(works)}
`;

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              thinkingConfig: { thinkingBudget: 0 },
              responseMimeType: 'application/json',
              responseSchema: {
                type: 'OBJECT',
                properties: {
                  index: {
                    type: 'ARRAY',
                    items: {
                      type: 'OBJECT',
                      properties: {
                        id: { type: 'STRING' },
                        keywords: {
                          type: 'ARRAY',
                          items: { type: 'STRING' }
                        }
                      },
                      required: ['id', 'keywords']
                    }
                  }
                },
                required: ['index']
              },
              temperature: 0.2
            }
          })
        }
      );

      if (!response.ok) {
        const errText = await response.text();
        console.error('Gemini Index Error:', errText);
        return res.status(502).json({ error: 'Failed to generate index' });
      }

      const data = await response.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      const parsed = JSON.parse(text || '{"index":[]}');
      return res.status(200).json({ index: parsed.index || [] });
    }

    // モードB：ローカル辞書でヒットしなかった場合のリアルタイムAI検索（高速設定）
    if (!query) {
      return res.status(400).json({ error: 'Missing query' });
    }

    const searchPrompt = `ユーザーの検索イメージに合う作品IDを関連度順に返してください。少しでも雰囲気やニュアンスが近ければ含めること。

【検索クエリ】${query}
【作品リスト】${JSON.stringify(works)}
`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: searchPrompt }] }],
          generationConfig: {
            thinkingConfig: { thinkingBudget: 0 },
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                matchedIds: {
                  type: 'ARRAY',
                  items: { type: 'STRING' }
                }
              },
              required: ['matchedIds']
            },
            temperature: 0.2
          }
        })
      }
    );

    if (!response.ok) {
      return res.status(502).json({ error: 'Failed to search via Gemini' });
    }

    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    const parsed = JSON.parse(text || '{"matchedIds":[]}');
    return res.status(200).json({ matchedIds: parsed.matchedIds || [] });
  } catch (error) {
    console.error('API Error:', error);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}
