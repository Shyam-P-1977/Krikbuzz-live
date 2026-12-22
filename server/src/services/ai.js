import { GoogleGenAI } from "@google/genai";
import { computeMatchStatsFromBalls, formatOvers } from "./cricketUtils.js";

let cachedClient = null;
let cachedApiKey = null;
let testAiAdapter = null;

export function setAiAdapterForTesting(adapter) {
  testAiAdapter = adapter;
}

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "replace_with_your_gemini_api_key") {
    return null;
  }
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({ apiKey });
    cachedApiKey = apiKey;
  }
  return cachedClient;
}

function getModelName() {
  return process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
}

const LOCAL_ABUSE_PATTERNS = [
  /\b(fuck|fucking|fucker|shit|bullshit|bitch|asshole|bastard|motherfucker|dickhead|cunt|slut|whore|retard|faggot)\b/i,
  /\b(kill yourself|kys|go die|i will kill you|drop dead)\b/i,
];

function checkLocalAbuse(text) {
  return LOCAL_ABUSE_PATTERNS.some((pattern) => pattern.test(text));
}

function parseJsonObject(rawText) {
  if (!rawText) return null;
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    return null;
  }
}

/**
 * Moderate chat message for abuse before saving or broadcasting.
 */
export async function moderateChatMessage(text) {
  const trimmed = String(text || "").trim();
  if (!trimmed) {
    return { allowed: false, reason: "Message cannot be empty" };
  }

  if (checkLocalAbuse(trimmed)) {
    return {
      allowed: false,
      reason: "Message blocked for abusive or profane language",
    };
  }

  if (testAiAdapter?.moderateChat) {
    return testAiAdapter.moderateChat(trimmed);
  }

  const client = getGeminiClient();
  if (!client) {
    return { allowed: true, provider: "local" };
  }

  try {
    const prompt = [
      "You moderate a live cricket fan chat.",
      "Allow enthusiastic cheering, friendly team banter, cricket terms (e.g., smash, kill the chase, out, bowled), and criticism of match play.",
      "Block hate speech, slurs, profanity, harassment, personal threats, sexual abuse, or toxic abuse.",
      'Respond strictly as JSON: {"abusive": boolean, "reason": string}.',
      `Message: ${JSON.stringify(trimmed)}`,
    ].join("\n");

    const response = await client.models.generateContent({
      model: getModelName(),
      contents: prompt,
    });

    const parsed = parseJsonObject(response?.text);
    if (parsed && parsed.abusive === true) {
      return {
        allowed: false,
        reason: parsed.reason || "Message blocked by moderation policy",
        provider: "gemini",
      };
    }

    return { allowed: true, provider: "gemini" };
  } catch (err) {
    console.warn("Gemini moderation fallback (allowing clean local check):", err.message);
    return { allowed: true, provider: "local-fallback" };
  }
}

function buildFallbackCommentary(ball) {
  const prefix = `${ball.overDisplay} (${ball.bowlerName} to ${ball.batterName})`;
  if (ball.isWicket) {
    return `${prefix}: OUT! ${ball.batterName} departs (${ball.wicketType || "out"}), ${ball.battingTeamShort} now ${ball.totalRunsAfter}/${ball.wicketsAfter}.`;
  }
  if (ball.extraType === "wide") {
    return `${prefix}: Wide ball down leg, 1 extra added — ${ball.battingTeamShort} move to ${ball.totalRunsAfter}/${ball.wicketsAfter}.`;
  }
  if (ball.extraType === "noball") {
    return `${prefix}: No-ball! ${ball.runs} run(s) added (${ball.batterRuns} off the bat), score ${ball.totalRunsAfter}/${ball.wicketsAfter}.`;
  }
  if (ball.batterRuns === 6) {
    return `${prefix}: SIX! ${ball.batterName} launches it over the ropes — ${ball.battingTeamShort} ${ball.totalRunsAfter}/${ball.wicketsAfter}.`;
  }
  if (ball.batterRuns === 4) {
    return `${prefix}: FOUR! Crisply dispatched to the boundary — ${ball.battingTeamShort} ${ball.totalRunsAfter}/${ball.wicketsAfter}.`;
  }
  if (ball.runs === 0) {
    return `${prefix}: Dot ball, tight line from ${ball.bowlerName} (${ball.totalRunsAfter}/${ball.wicketsAfter}).`;
  }
  return `${prefix}: ${ball.runs} run${ball.runs > 1 ? "s" : ""} taken, ${ball.battingTeamShort} reach ${ball.totalRunsAfter}/${ball.wicketsAfter}.`;
}

/**
 * Generate one line of AI commentary using ONLY that delivery's recorded data.
 */
export async function generateBallCommentary(ball) {
  if (testAiAdapter?.generateCommentary) {
    return testAiAdapter.generateCommentary(ball);
  }

  const client = getGeminiClient();
  if (!client) {
    return buildFallbackCommentary(ball);
  }

  try {
    const ballFacts = {
      innings: ball.innings,
      overDisplay: ball.overDisplay,
      battingTeam: ball.battingTeamShort,
      bowlerName: ball.bowlerName,
      batterName: ball.batterName,
      runs: ball.runs,
      batterRuns: ball.batterRuns,
      extraType: ball.extraType,
      extraRuns: ball.extraRuns,
      isWicket: ball.isWicket,
      wicketType: ball.wicketType || null,
      scoreAfter: `${ball.totalRunsAfter}/${ball.wicketsAfter}`,
      oversAfter: ball.oversAfter,
    };

    const prompt = [
      "Write exactly ONE punchy sentence (max 22 words) of cricket commentary using ONLY the fields in this delivery JSON.",
      "Do NOT invent any external match history, career stats, pitch info, or unrecorded details.",
      `Delivery JSON: ${JSON.stringify(ballFacts)}`,
    ].join("\n");

    const response = await client.models.generateContent({
      model: getModelName(),
      contents: prompt,
    });

    const text = response?.text?.trim().replace(/\s+/g, " ");
    if (text) {
      return text;
    }
  } catch (err) {
    console.warn("Gemini commentary fallback:", err.message);
  }

  return buildFallbackCommentary(ball);
}

const UNSUPPORTED_PATTERNS = [
  /\b(weather|rain|temperature|forecast|humidity|wind|pitch\s*report)\b/i,
  /\b(umpire|referee|coach|owner|captain|salary|net\s*worth|age|height|wife|husband|jersey)\b/i,
  /\b(crowd|attendance|ticket|sponsor|broadcast|channel)\b/i,
  /\b(world\s*cup|ipl|ashes|olympics|2011|2019|2023|2024|president|prime\s*minister|stock|bitcoin|recipe|capital\s+of)\b/i,
  /\b(predict\s+who\s+will\s+win|guaranteed\s+winner|betting\s+odds)\b/i,
];

function buildVerifiedTopScorerAnswer(stats) {
  if (!stats.topScorers || stats.topScorers.length === 0) {
    return "No batting totals have been recorded yet in this game.";
  }

  if (stats.isTopScorerTie) {
    const names = stats.topScorers
      .map((b) => `${b.name} (${b.team}, ${b.runs} runs off ${b.balls} balls)`)
      .join(" and ");
    return `There is a tie for top scorer: ${names} both lead with ${stats.topScorers[0].runs} runs each.`;
  }

  const top = stats.topScorers[0];
  return `${top.name} (${top.team}) is the top scorer with ${top.runs} runs off ${top.balls} balls (${top.fours} fours, ${top.sixes} sixes).`;
}

function buildVerifiedLastOverAnswer(stats) {
  if (!stats.lastCompletedOver) {
    return "No over has been completed yet in the current game.";
  }
  const o = stats.lastCompletedOver;
  return `${o.runs} runs came in the last completed over (Innings ${o.innings}, Over ${o.over}), bowled by ${o.bowlerName}, with ${o.wickets} wicket${o.wickets === 1 ? "" : "s"}.`;
}

function buildDeterministicGroundedAnswer(match, stats, question) {
  const q = String(question || "").trim();

  if (UNSUPPORTED_PATTERNS.some((re) => re.test(q))) {
    return "The stored match records do not contain that information. I can only answer questions about the recorded match score, deliveries, batters, bowlers, overs, and result.";
  }

  if (stats.totalDeliveries === 0) {
    return "No deliveries have been recorded in the current game yet, so live stats are still starting.";
  }

  if (/(top\s*scor|highest\s*(run|scor)|most\s*runs|leading\s*scor|best\s*bat)/i.test(q)) {
    return buildVerifiedTopScorerAnswer(stats);
  }

  if (/(last\s+completed\s+over|previous\s+over|last\s+over)/i.test(q)) {
    return buildVerifiedLastOverAnswer(stats);
  }

  const overMatch = q.match(/\bover\s*(\d+)\b/i);
  if (overMatch) {
    const overNum = Number(overMatch[1]);
    const matchingOvers = stats.allOvers.filter((o) => o.over === overNum);
    if (matchingOvers.length === 0) {
      return `The stored match records do not contain deliveries for Over ${overNum} yet.`;
    }
    return matchingOvers
      .map(
        (o) =>
          `Innings ${o.innings}, Over ${o.over}: ${o.runs} runs, ${o.wickets} wicket(s) (${o.completed ? "completed" : `${o.legalBalls}/6 legal balls`}).`
      )
      .join(" ");
  }

  if (/(wicket|bowler|bowling)/i.test(q)) {
    if (stats.topBowlers.length === 0) {
      return "No wickets have fallen yet in the current game.";
    }
    const list = stats.topBowlers
      .map((b) => `${b.name} (${b.wickets}/${b.runsConceded} in ${formatOvers(b.legalBalls)} ov)`)
      .join(" and ");
    return `Leading wicket-taker(s) in this game: ${list}.`;
  }

  if (/(extra|wide|no[-\s]?ball)/i.test(q)) {
    return `Extras so far — Innings 1: ${stats.innings1.extras.total} (${stats.innings1.extras.wides}w, ${stats.innings1.extras.noBalls}nb); Innings 2: ${stats.innings2.extras.total} (${stats.innings2.extras.wides}w, ${stats.innings2.extras.noBalls}nb).`;
  }

  if (/(four|six|boundar)/i.test(q)) {
    return `Recorded boundaries in this game: ${stats.boundaries.fours} fours and ${stats.boundaries.sixes} sixes.`;
  }

  if (/(score|chase|target|need|remain|who\s+is\s+winning|status|result|summary)/i.test(q)) {
    const inn1 = `${match.innings1.battingTeamShort} ${stats.innings1.totalRuns}/${stats.innings1.wickets} (${stats.innings1.overs} ov, RR ${stats.innings1.runRate})`;
    if (match.status === "completed") {
      return `${match.resultText} (${inn1}; ${match.innings2.battingTeamShort} ${stats.innings2.totalRuns}/${stats.innings2.wickets} in ${stats.innings2.overs} ov).`;
    }
    if (match.innings === 2 && match.target != null) {
      const needed = Math.max(0, match.target - stats.innings2.totalRuns);
      const ballsLeft = Math.max(0, match.maxOvers * 6 - stats.innings2.legalBalls);
      return `${match.innings2.battingTeamShort} are ${stats.innings2.totalRuns}/${stats.innings2.wickets} (${stats.innings2.overs} ov), chasing ${match.target} (${needed} needed from ${ballsLeft} balls). Earlier: ${inn1}.`;
    }
    return `${inn1} in Innings 1.`;
  }

  // Check if a specific batter or bowler name is mentioned
  const lowerQ = q.toLowerCase();
  const matchedBatter = stats.allBatters.find((b) =>
    lowerQ.includes(b.name.toLowerCase()) ||
    b.name.toLowerCase().split(" ").some((part) => part.length > 2 && lowerQ.includes(part))
  );
  if (matchedBatter) {
    return `${matchedBatter.name} (${matchedBatter.team}) has scored ${matchedBatter.runs} runs off ${matchedBatter.balls} balls (${matchedBatter.fours} fours, ${matchedBatter.sixes} sixes)${matchedBatter.isOut ? ", out" : ", not out"}.`;
  }

  const matchedBowler = stats.allBowlers.find((b) =>
    lowerQ.includes(b.name.toLowerCase()) ||
    b.name.toLowerCase().split(" ").some((part) => part.length > 2 && lowerQ.includes(part))
  );
  if (matchedBowler) {
    return `${matchedBowler.name} has bowled ${formatOvers(matchedBowler.legalBalls)} overs, conceding ${matchedBowler.runsConceded} runs for ${matchedBowler.wickets} wicket(s).`;
  }

  return "The stored match records do not contain the answer to that question. Try asking about the score, top scorer, last completed over, bowlers, boundaries, or chase status.";
}

/**
 * Answer "Ask the Match" strictly grounded in stored Match and Ball documents.
 */
export async function answerMatchQuestion(match, balls, question) {
  const trimmedQuestion = String(question || "").trim();
  const stats = computeMatchStatsFromBalls(match, balls);

  if (UNSUPPORTED_PATTERNS.some((re) => re.test(trimmedQuestion))) {
    return "The stored match records do not contain that information. I can only answer questions about the recorded match score, deliveries, batters, bowlers, overs, and result.";
  }

  if (stats.totalDeliveries === 0) {
    return "No deliveries have been recorded in the current game yet, so match statistics are not available yet.";
  }

  // Always compute verified deterministic stats first for top-scorer & ties
  const isTopScorerQuery = /(top\s*scor|highest\s*(run|scor)|most\s*runs|leading\s*scor|best\s*bat)/i.test(
    trimmedQuestion
  );
  const verifiedTopScorerAnswer = buildVerifiedTopScorerAnswer(stats);
  const verifiedLastOverAnswer = buildVerifiedLastOverAnswer(stats);

  if (testAiAdapter?.answerMatch) {
    return testAiAdapter.answerMatch({
      match,
      stats,
      question: trimmedQuestion,
      verifiedTopScorerAnswer,
      verifiedLastOverAnswer,
    });
  }

  const client = getGeminiClient();
  if (!client) {
    return buildDeterministicGroundedAnswer(match, stats, trimmedQuestion);
  }

  try {
    const verifiedFacts = {
      matchTitle: match.title,
      gameId: match.currentGameId,
      status: match.status,
      innings: match.innings,
      target: match.target,
      resultText: match.resultText || null,
      verifiedTopScorers: stats.topScorers,
      isTopScorerTie: stats.isTopScorerTie,
      verifiedLastCompletedOver: stats.lastCompletedOver,
      innings1: stats.innings1,
      innings2: stats.innings2,
      oversSummary: stats.allOvers,
      topBowlers: stats.topBowlers,
      boundaries: stats.boundaries,
    };

    const prompt = [
      "You are Krikbuzz Live's match analyst.",
      "Answer the user's question using ONLY the verified_match_facts JSON below.",
      "Do NOT invent any data, player info, weather, umpires, or historical facts outside verified_match_facts.",
      "If verified_match_facts does not contain the answer, respond clearly that the stored match records do not contain that information.",
      "If the question asks for the top scorer and isTopScorerTie is true, explicitly name ALL tied top scorers and their exact run totals.",
      `verified_match_facts: ${JSON.stringify(verifiedFacts)}`,
      `Question: ${JSON.stringify(trimmedQuestion)}`,
    ].join("\n");

    const response = await client.models.generateContent({
      model: getModelName(),
      contents: prompt,
    });

    const answer = response?.text?.trim();
    if (answer) {
      // Safety check: ensure top-scorer answers never omit a tied batter
      if (isTopScorerQuery && stats.isTopScorerTie) {
        const includesAllTied = stats.topScorers.every((b) =>
          answer.toLowerCase().includes(b.name.toLowerCase())
        );
        if (!includesAllTied) {
          return verifiedTopScorerAnswer;
        }
      }
      return answer;
    }
  } catch (err) {
    console.warn("Gemini Ask fallback:", err.message);
  }

  return buildDeterministicGroundedAnswer(match, stats, trimmedQuestion);
}
