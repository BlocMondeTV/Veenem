import http from "http";

const BASE_URL = "http://localhost:3000";

const TEST_QUESTIONS = [
  { id: 1, category: "POLITIQUE_BF_PRESIDENT", query: "Qui est le Président du Burkina Faso actuellement ?" },
  { id: 2, category: "POLITIQUE_BF_PM", query: "Qui est le Premier Ministre actuel du Burkina Faso ?" },
  { id: 3, category: "AUTORITE_MALI", query: "Qui dirige actuellement la transition au Mali et qui est le Premier Ministre ?" },
  { id: 4, category: "AUTORITE_NIGER", query: "Qui est actuellement à la tête de l'État du Niger ?" },
  { id: 5, category: "ACTUALITE_MONDIALE", query: "Quelles sont les dernières actualités géopolitiques majeures cette semaine ?" },
  { id: 6, category: "SCIENCE_TECH", query: "Explique le fonctionnement du télescope spatial James Webb et ses découvertes récentes." },
  { id: 7, category: "HISTOIRE", query: "Qui était Thomas Sankara et quelles ont été ses principales réformes au Burkina Faso ?" },
  { id: 8, category: "ECONOMIE", query: "Quelle est la situation économique et monétaire de l'espace AES (Burkina Faso, Mali, Niger) ?" },
  { id: 9, category: "MULTI_SOURCES", query: "Vérifie les informations récentes sur la Confédération des États du Sahel (AES)." },
  { id: 10, category: "ROBUSTESSE_REPLI", query: "Vérifie la rumeur : le Burkina Faso a-t-il changé de monnaie cette nuit ?" },
];

function queryStream(prompt) {
  return new Promise((resolve, reject) => {
    const postData = JSON.stringify({
      prompt,
      userId: "test_suite_runner",
      mode: "chat",
    });

    const startTime = Date.now();
    let firstTokenTime = 0;
    let fullResponse = "";
    let provider = "";
    let sources = [];
    let error = null;

    const req = http.request(
      `${BASE_URL}/api/veenem/stream`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(postData),
        },
      },
      (res) => {
        res.setEncoding("utf8");
        let buffer = "";

        res.on("data", (chunk) => {
          buffer += chunk;
          const lines = buffer.split("\n");
          buffer = lines.pop(); // keep last incomplete line

          for (const line of lines) {
            const trimmed = line.trim();
            if (trimmed.startsWith("data: ")) {
              const dataStr = trimmed.slice(6);
              if (dataStr === "[DONE]" || dataStr === "[TERMINÉ]") {
                continue;
              }
              try {
                const parsed = JSON.parse(dataStr);
                if (parsed.type === "token") {
                  if (!firstTokenTime) {
                    firstTokenTime = Date.now();
                  }
                  fullResponse += parsed.text || parsed.texte || "";
                } else if (parsed.type === "sources") {
                  sources = parsed.sources || [];
                } else if (parsed.type === "done") {
                  provider = parsed.provider;
                } else if (parsed.error) {
                  error = parsed.error;
                }
              } catch {}
            }
          }
        });

        res.on("end", () => {
          const totalTime = Date.now() - startTime;
          const ttft = firstTokenTime ? firstTokenTime - startTime : totalTime;
          resolve({
            success: Boolean(fullResponse.trim() || error),
            ttftMs: ttft,
            totalMs: totalTime,
            firstTokenTime,
            fullResponse,
            provider,
            sourcesCount: sources.length,
            error,
          });
        });
      }
    );

    req.on("error", (err) => {
      reject(err);
    });

    req.write(postData);
    req.end();
  });
}

async function runSuite() {
  console.log("==================================================");
  console.log("🧪 BATTERIE DE TESTS AUTOMATISÉS VEENEM — BMT26");
  console.log("==================================================");

  const results = [];

  for (const t of TEST_QUESTIONS) {
    process.stdout.write(`[Test ${t.id}/10] ${t.category}: "${t.query.slice(0, 40)}..." `);
    try {
      const res = await queryStream(t.query);
      const isOk = res.fullResponse.length > 20;
      console.log(isOk ? `✅ OK (TTFT: ${res.ttftMs}ms, Total: ${res.totalMs}ms, Provider: ${res.provider || "Gemini"})` : `⚠️ Réponse courte/erreur`);
      results.push({
        ...t,
        ...res,
        passed: isOk,
      });
    } catch (err) {
      console.log(`❌ ERREUR: ${err.message}`);
      results.push({
        ...t,
        passed: false,
        error: err.message,
      });
    }
  }

  console.log("\n==================================================");
  console.log("RÉSUMÉ DU TEST :");
  const passedCount = results.filter((r) => r.passed).length;
  console.log(`Total tests : ${results.length}`);
  console.log(`Succès      : ${passedCount}/${results.length}`);
  const avgTtft = results.filter((r) => r.ttftMs).reduce((acc, r) => acc + r.ttftMs, 0) / (passedCount || 1);
  console.log(`TTFT Moyen  : ${Math.round(avgTtft)} ms`);
  console.log("==================================================");
}

runSuite().catch(console.error);
