export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
  }

  try {
    const { query, works } = req.body;
    if (!query || !Array.isArray(works)) {
      return res.status(400).json({ error: 'Invalid request payload' });
    }

    const prompt = `あなたはクリエイターのポートフォリオサイトの検索アシスタントです。
ユーザーの検索クエリ（雰囲気、ジャンル、感情、イメージなど）に合う作品を、以下の作品リストから選び出してください。

【検索クエリ】
${query}

【ルール】
- タイトル、担当タグ、概要欄のテキストから曲調や世界観を総合的に判断すること。
- 検索クエリに最も合致する順（関連度が高い順）に作品ID（id）を並べて返すこと。
- 少しでも雰囲気やニュアンスが近いものがあれば積極的に含め、全く合わないものは除外すること。
- 出力は必ず以下のJSON形式のみとし、余計な解説は含めないこと。

【作品リスト】
${JSON.stringify(works)}
`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                matchedIds: {
                  type: 'ARRAY',
                  items: { type: 'STRING' },
                  description: '検索クエリに合致する作品IDの配列（関連度順）'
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
      const errorText = await response.text();
      console.error('Gemini API Error:', errorText);
      return res.status(502).json({ error: 'Failed to communicate with Gemini API' });
    }

    const data = await response.json();
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    const parsed = JSON.parse(text || '{"matchedIds":[]}');

    return res.status(200).json({ matchedIds: parsed.matchedIds || [] });
  } catch (error) {
    console.error('Search API Error:', error);
    return res.status(500).json({ error: 'Internal Server Error' });
  }
}
