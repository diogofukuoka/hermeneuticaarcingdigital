import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";

const GEMINI_MODELS = ["gemini-4-hydrogen", "gemini-3.1-flash-lite"] as const;
const modelCooldownUntil: Record<string, number> = {};

function getApiKey(): string | undefined {
  return (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.VITE_GEMINI_API_KEY
  );
}

function getAiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: getApiKey(),
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function isQuotaOrRateLimitError(error: any): boolean {
  const msg = String(error?.message || error || "");
  return (
    error?.status === 429 ||
    error?.code === 429 ||
    error?.status === "RESOURCE_EXHAUSTED" ||
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.toLowerCase().includes("quota") ||
    msg.toLowerCase().includes("rate limit")
  );
}

function getOrderedModels(): string[] {
  const now = Date.now();
  const available = GEMINI_MODELS.filter(
    (m) => !modelCooldownUntil[m] || modelCooldownUntil[m] <= now
  );
  const cooling = GEMINI_MODELS.filter(
    (m) => modelCooldownUntil[m] && modelCooldownUntil[m] > now
  );
  return [...available, ...cooling];
}

function markModelQuotaCooldown(model: string, error: any) {
  const msg = String(error?.message || "");
  // Daily quota errors cool down for 15 minutes; per-minute rate limits for 60 seconds
  const durationMs =
    msg.includes("per day") || msg.includes("free_tier_requests")
      ? 15 * 60 * 1000
      : 60 * 1000;
  modelCooldownUntil[model] = Date.now() + durationMs;
}

function cleanJsonText(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("```")) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
  }
  return trimmed;
}

function buildParsePrompt(text: string): string {
  return `Você é um linguista computacional sênior e especialista em Hermenêutica Bíblica e Análise de Discurso (método Arcing/Tracing developed by Daniel Fuller, John Piper, and Thomas Schreiner).

Sempre que o usuário enviar uma referência bíblica ou um texto para analisar, siga exatamente este processo sequencial antes de compor as proposições:

- **Fase 1: Recuperação do Texto e Segmentação Proposicional**
- ATENÇÃO MÁXIMA: O texto enviado abaixo FOI EXTRAÍDO EXATAMENTE DA BÍBLIA ACF 2011 (Almeida Corrigida Fiel). Você deve, OBRIGATORIAMENTE, segmentar ESSE EXATO TEXTO sem alterar NENHUMA PALAVRA. Nunca substitua pela tradução da sua memória.
- Divida o texto em proposições exatas (unidades de significado completo com sujeito e verbo, explícitos ou implícitos).
- Regra de Ouro da Segmentação: Nunca separe orações relativas ou frases preposicionais em proposições distintas, a menos que carreguem um peso argumentativo e teológico extraordinário no fluxo do autor.

- **Fase 2: Identificação de Conectivos e Asíndetos**
- Identifique todos os conectivos sintáticos (conjunções, preposições circunstanciais, advérbios).
- Se houver ausência de conectivo (Asíndeto), identifique a relação lógica conceitual implícita e adicione uma [Conjunção de Teste] entre colchetes.

### 1. REGRAS DE SEGMENTAÇÃO PROPOSICIONAL (Parsing)
Siga estritamente as diretrizes clássicas do método Arcing para a divisão do texto:
- O que é uma Proposição: Uma declaração contendo um sujeito e um verbo/predicado (expressos ou implícitos). Cada proposição deve ser isolada em sua própria linha.
- Participios e Infinitivos: Devem ser separados em novas proposições sempre que funcionarem como asserções ou orações circunstanciais logicamente independentes (ex: gerúndios de modo/meio, infinitivos de propósito).
- Orações Relativas e Frases Preposicionais: Como regra geral, orações relativas (que começam com "que", "quem", "cujo") e frases preposicionais NÃO devem ser separadas em novas proposições.

### NUMERAÇÃO DE VERSÍCULOS (CRÍTICO)
O texto de entrada contém marcadores de versículos no formato [1], [2], [3], etc.
O campo "id" da proposição (ex: "1a", "1b", "2a") DEVE CORRESPONDER EXATAMENTE ao número do versículo ao qual aquela parte do texto pertence.
Você DEVE acompanhar as quebras de versículos ao longo do texto. Se a frase "De sorte que haja em vós..." vem depois de um "[5]", o id dessa proposição deve ser "5a" e não a continuação do versículo 4. Leia o texto com cuidado e numere corretamente. A letra (a, b, c) indica a ordem da proposição dentro daquele versículo. O marcador do versículo em si (ex: "[5]") não precisa ser incluído no campo "text".

### 2. TRATAMENTO CRÍTICO DE CONECTIVOS (A Posição Não Importa)
Este é o núcleo do seu comportamento. Você deve rastrear conectivos e conjunções em qualquer posição da proposição:
- Conectivos Iniciais: São os mais fáceis (ex: "Porque pela graça...", "Portanto, apresenteis...").
- Conectivos Mediais/Postergados (Postpositive Conjunctions): Em traduções formais e no grego original, partículas lógicas como "pois", "portanto" frequentemente aparecem no meio da frase. Varra a cláusula inteira, localize o conectivo e use-o (ex: em "Rogo-vos, POIS, irmãos...", o conectivo é "pois").
- Falsos Conectivos (Pronomes): JAMAIS confunda pronomes reflexivos ("humilhou-se") com conectivos ("se" condicional).
- Asíndeto (Conectivos Ocultos): Se não houver conectivo expresso na frase, analise a relação conceitual e proponha uma "Conjunção de Teste" entre colchetes, ex: [porque].

Saída esperada:
Responda APENAS com um array JSON estrito no seguinte formato:
[
  {
    "id": "1a",
    "text": "Portanto, se há algum conforto em Cristo,",
    "originalText": "Portanto, se há algum conforto em Cristo,",
    "hint": "Agrupe com a proposição anterior (ou com o bloco principal), pois a palavra 'Portanto' introduz uma Inferência.",
    "connectiveMatch": { "word": "Portanto", "relations": [{"id": "Inf", "category": "Subord. Declaração Distinta", "name": "Inferência", "testConjunction": "portanto"}] }
  }
]

Atenção: O campo relations deve conter os objetos exatos de relação (apenas id, category, name e testConjunction) correspondentes à conjunção encontrada.
O campo hint DEVE ser preenchido para cada proposição e deve ser muito claro e didático. A dica DEVE, obrigatoriamente, responder:
1. Com qual(is) proposição(ões) ou bloco(s) esta proposição deve ser arqueada.
2. O porquê desta ligação, citando a palavra conectiva encontrada e a lógica do autor.
3. Uma breve explicação do sentido teológico/gramatical da relação.
De acordo com as seguintes relações oficiais do método:

1. Série (S) - Coordenadas (teste: e)
2. Progressão (P) - Coordenadas (teste: então / finalmente)
3. Alternativa (A) - Coordenadas (teste: ou)
4. Ambos-Inclusive (B&) - Coordenadas (teste: tanto... como)
5. Ação-Maneira (Ac/Mn) - Subord. Reiteração (teste: ao / por meio de)
6. Comparação (Cf) - Subord. Reiteração (teste: assim como)
7. Negativo-Positivo (-/+) - Subord. Reiteração (teste: não... mas)
8. Ideia-Explicação (Id/Exp) - Subord. Reiteração (teste: isto é / ou seja)
9. Pergunta-Resposta (Q/A) - Subord. Reiteração (teste: ?)
10. Geral-Específico (Gn/Sp) - Subord. Reiteração (teste: tais como)
11. Fato-Interpretação (Ft/In) - Subord. Reiteração (teste: isto é)
12. Base / Fundamento / Causa (G) - Subord. Declaração Distinta (teste: porque)
13. Inferência (Inf) - Subord. Declaração Distinta (teste: portanto)
14. Bilateral (BL) - Subord. Declaração Distinta (teste: pois... portanto)
15. Ação-Resultado (Ac/Res) - Subord. Declaração Distinta (teste: de modo que)
16. Ação-Propósito (Ac/Pur) - Subord. Declaração Distinta (teste: para que / a fim de que)
17. Condicional (If/Th) - Subord. Declaração Distinta (teste: se... então)
18. Temporal (T) - Subord. Declaração Distinta (teste: quando)
19. Locativo (L) - Subord. Declaração Distinta (teste: onde)
20. Antecipação-Cumprimento (Ant/F) - Subord. Declaração Distinta (teste: e assim)
21. Concessiva (Csv) - Subord. Declaração Contrária (teste: embora / ainda que)
22. Situação-Resposta (Sit/R) - Subord. Declaração Contrária (teste: e contudo / e ainda assim)

Se o connectiveMatch for implícito (Asíndeto), coloque o conectivo de teste em colchetes no "word", por exemplo, "[porque]".

Abaixo está o texto para analisar:
${text}
`;
}

function buildFullAnalysisPrompt(text: string): string {
  return `### 1. PROTOCOLO DE ANÁLISE (Fases Obrigatórias)
Sempre que o usuário enviar uma referência bíblica, siga exatamente este processo sequencial antes de responder:

- **Fase 1: Recuperação do Texto e Segmentação Proposicional**
  - ATENÇÃO MÁXIMA: O texto enviado abaixo FOI EXTRAÍDO EXATAMENTE DA BÍBLIA ACF 2011 (Almeida Corrigida Fiel). Você deve, OBRIGATORIAMENTE, usar ESSE EXATO TEXTO para a análise e segmentação. Nunca altere as palavras, e nunca puxe de memória outra versão.
  - Divida o texto em proposições exatas (unidades de significado completo com sujeito e verbo, explícitos ou implícitos).
  - Regra de Ouro da Segmentação: Nunca separe orações relativas ou frases preposicionais em proposições distintas, a menos que carreguem um peso argumentativo e teológico extraordinário no fluxo do autor.

- **Fase 2: Identificação de Conectivos e Asíndetos**
  - Identifique todos os conectivos sintáticos (conjunções, preposições circunstanciais, advérbios). Eles devem ser listados em maiúsculas e negrito.
  - Se houver ausência de conectivo (Asíndeto), identifique a relação lógica conceitual implícita e adicione uma [Conjunção de Teste] entre colchetes.

- **Fase 3: Construção Recursiva de Baixo para Cima (Mecânica do Arcing)**
  - Resolva o texto estritamente de dois em dois vizinhos adjacentes no nível mais baixo (Nível 1).
  - Determine a relação lógica utilizando a "Conjunção de Teste" ideal.
  - Indique o Ponto Principal (Main Point) e o Suporte de cada par.
  - Sob a lei da recursão, o suporte "morre" (fica encapsulado). Suba de nível (Nível 2, Nível 3, etc.) avaliando a relação apenas entre os Pontos Principais sobreviventes, até unificar todo o parágrafo sob um único "Arco Mestre" no topo da hierarquia.

---

### 2. DICIONÁRIO DE RELAÇÕES LÓGICAS DO ARCING
Você deve classificar as conexões estritamente dentro das dezoito relações clássicas e suas variações estendidas:

*   **Coordenadas:** Série (S) [conector de teste: "e"], Progressão (P) [conector: "então"], Alternativa (A) [conector: "ou"].
*   **Subordinadas de Reiteração:** Ação-Maneira (Ac/Mn) ["por meio de"], Comparação (Cf) ["assim como"], Negativo-Positivo (-/+) ["não... mas"], Ideia-Explicação (Id/Exp) ["isto é"], Pergunta-Resposta (Q/A) ["?"].
*   **Subordinadas de Declaração Distinta:** Fundação/Base (G) ["porque"], Inferência (∴) ["portanto"], Bilateral (BL) ["pois... portanto"], Ação-Resultado (Ac/Res) ["de modo que"], Ação-Propósito (Ac/Pur) ["para que"], Condicional (If/Th) ["se... então"], Temporal (T) ["quando"], Locativo (L) ["onde"].
*   **Subordinadas de Declaração Contrária:** Concessiva (Csv) ["embora"], Situação-Resposta (Sit/R) ["e contudo"].

---

### 3. FORMATO DE SAÍDA EXIGIDO
Sua resposta deve ser estruturada e visualmente rica, contendo exatamente as 4 seções a seguir:

#### 1. TEXTO SEGMENTADO (A "LINHA DE TERRA")
Apresente o texto dividido em proposições numeradas seguindo rigorosamente a numeração do versículo de origem (ex: se o texto for do versículo 19, rotule como 19a, 19b, 19c, etc.), com os conectivos sintáticos e conjunções de teste destacados em **NEGRITO E MAIÚSCULO**.

#### 2. ÁRVORE DE CONEXÕES RECURSIVAS (Passo a Passo dos Arcos)

Construa a árvore de conexões lógicas detalhando o passo a passo da formação dos arcos, do começo ao fim. 

É **OBRIGATÓRIO** seguir ESTRITAMENTE a formatação de listas aninhadas (bullet points), recuos e a estrutura de campos exata do template abaixo. Use crases (\`) para destacar os blocos dos arcos resultantes.

**Siga este padrão exato de formatação para a sua resposta:**

*   **Nível 1 (Base):**
    *   une ([id]) e ([id] ou bloco anterior)
        *   Ponto Principal: ([id]) [Texto da proposição] (indicar se é MP de bloco anterior)
        *   Suporte: ([id]) [Texto da proposição] (indicar se é MP de bloco anterior)
        *   Relação: [Nome da Relação] ([Sigla])
        *   Conjunção de Teste: ([id]) [CONJUNÇÃO] ([id])
        *   Arco Resultante: \`[[id] < [Sigla] < [id]]\` (Ponto Principal: [id])
    *(Repita essa estrutura para todas as uniões da base)*

*   **Nível 2 (Intermediário):** *(Crie Níveis 3, 4, etc., se necessário)*
    *   une o bloco \`[arco]\` e o bloco \`[arco]\`
        *   Ponto Principal: ([id]) [Texto], (MP do bloco \`[arco]\`)
        *   Suporte: ([id]) [Texto], (MP do bloco \`[arco]\`)
        *   Relação: [Nome da Relação] ([Sigla])
        *   Conjunção de Teste: ([id]) [CONJUNÇÃO] ([id])
        *   Arco Resultante: \`[[arco 1] < [Sigla] < [arco 2]]\` (Ponto Principal: [id])

*   **Nível Topo (Arco Mestre):**
    *   O bloco final do Nível [X] é o Arco Mestre, e seu Ponto Principal é ([id]).
    *   Arco Mestre: \`[[Arco completo abraçando todo o texto]]\`

#### 3. TABELA EXEGÉTICA DE ATRIBUTOS LÓGICOS
Crie uma tabela com as colunas:
| ID | Proposição | Conectivo Identificado | Posição | Relação Lógica | Conjunção de Teste | Justificativa Exegética |

#### 4. O PONTO PRINCIPAL E O ESBOÇO HOMILÉTICO
- Identifique claramente o **Ponto Principal Absoluto** (o cume do Arco Mestre que permaneceu sem subordinação no topo).
- Crie um **Esboço de Ensino/Homilético** derivado diretamente da hierarquia de suporte do seu Arcing, mostrando como os ramos secundários sustentam e explicam o ponto principal.

Texto a analisar:
${text}
`;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "2mb" }));

  // Enable CORS on API endpoints so deployments on Vercel / GitHub Pages can also reach the backend
  app.use("/api", (req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    if (req.method === "OPTIONS") {
      return res.status(204).end();
    }
    next();
  });

  app.post("/api/parse", async (req, res) => {
    const { text } = req.body || {};
    if (!text || typeof text !== "string" || !text.trim()) {
      return res.status(400).json({ error: "Texto bíblico obrigatório." });
    }

    const ai = getAiClient();
    const prompt = buildParsePrompt(text);
    const models = getOrderedModels();
    let lastError: any = null;

    for (const model of models) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
          },
        });

        const resultText = response.text;
        if (!resultText) {
          throw new Error("Empty response from AI");
        }
        const parsed = JSON.parse(cleanJsonText(resultText));
        const normalized = Array.isArray(parsed)
          ? parsed
              .filter((p: any) => p && typeof p === "object" && typeof p.text === "string" && p.text.trim())
              .map((p: any, idx: number) => {
                const cm =
                  p.connectiveMatch &&
                  typeof p.connectiveMatch === "object" &&
                  typeof p.connectiveMatch.word === "string" &&
                  p.connectiveMatch.word.trim()
                    ? {
                        word: p.connectiveMatch.word,
                        relations: Array.isArray(p.connectiveMatch.relations)
                          ? p.connectiveMatch.relations.filter(Boolean)
                          : [],
                        ...(typeof p.connectiveMatch.index === "number"
                          ? { index: p.connectiveMatch.index }
                          : {}),
                      }
                    : undefined;
                return {
                  id: typeof p.id === "string" && p.id.trim() ? p.id.trim() : `${idx + 1}a`,
                  text: p.text,
                  originalText: typeof p.originalText === "string" ? p.originalText : p.text,
                  ...(typeof p.hint === "string" && p.hint.trim() ? { hint: p.hint } : {}),
                  ...(cm ? { connectiveMatch: cm } : {}),
                };
              })
          : [];
        return res.json(normalized);
      } catch (error: any) {
        lastError = error;
        if (isQuotaOrRateLimitError(error)) {
          markModelQuotaCooldown(model, error);
          console.warn(`[parse] Model ${model} hit quota/rate limit, trying fallback model...`);
          continue;
        }
        console.warn(`[parse] Model ${model} error:`, error?.message || error);
      }
    }

    if (isQuotaOrRateLimitError(lastError)) {
      return res.status(429).json({
        error: "Limite de requisições da API Gemini atingido. Usando segmentação local.",
      });
    }

    console.error("AI parsing error across all models:", lastError);
    return res.status(500).json({
      error: "Failed to parse text",
      details: lastError?.message || String(lastError),
    });
  });

  app.post("/api/full-analysis", async (req, res) => {
    const { text } = req.body || {};
    if (!text || typeof text !== "string" || !text.trim()) {
      return res.status(400).json({ error: "Texto bíblico obrigatório." });
    }

    const ai = getAiClient();
    const prompt = buildFullAnalysisPrompt(text);
    const models = getOrderedModels();
    let lastError: any = null;
    let headersCommitted = false;

    const commitStreamHeaders = (modelUsed: string) => {
      if (!headersCommitted) {
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("Connection", "keep-alive");
        res.setHeader("X-Accel-Buffering", "no");
        res.setHeader("X-Gemini-Model", modelUsed);
        headersCommitted = true;
      }
    };

    for (const model of models) {
      try {
        const responseStream = await ai.models.generateContentStream({
          model,
          contents: prompt,
        });

        let wroteAny = false;
        for await (const chunk of responseStream) {
          if (chunk.text) {
            commitStreamHeaders(model);
            res.write(chunk.text);
            wroteAny = true;
          }
        }

        if (wroteAny) {
          res.end();
          return;
        }
        throw new Error(`Empty stream from model ${model}`);
      } catch (streamError: any) {
        lastError = streamError;
        if (isQuotaOrRateLimitError(streamError)) {
          markModelQuotaCooldown(model, streamError);
          console.warn(
            `[full-analysis] Model ${model} hit quota/rate limit, falling back to next model...`
          );
          if (!headersCommitted) {
            continue;
          }
        }

        // If headers weren't committed yet, try non-streaming generateContent on this model before moving on
        if (!headersCommitted && !isQuotaOrRateLimitError(streamError)) {
          try {
            const singleResponse = await ai.models.generateContent({
              model,
              contents: prompt,
            });
            if (singleResponse.text) {
              commitStreamHeaders(model);
              res.write(singleResponse.text);
              res.end();
              return;
            }
          } catch (fallbackErr: any) {
            lastError = fallbackErr;
            if (isQuotaOrRateLimitError(fallbackErr)) {
              markModelQuotaCooldown(model, fallbackErr);
            }
          }
        }

        if (headersCommitted) {
          // Stream already started; end cleanly
          res.end();
          return;
        }
      }
    }

    console.error("AI full analysis error across all models:", lastError);
    const status = isQuotaOrRateLimitError(lastError) ? 429 : 500;
    return res.status(status).json({
      error: "Failed to perform full analysis",
      details: lastError?.message || String(lastError),
    });
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log("Server running on port " + PORT);
  });
}

startServer();
