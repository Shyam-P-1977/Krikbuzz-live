import { Router } from "express";
import Match from "../models/Match.js";
import Ball from "../models/Ball.js";
import Prediction from "../models/Prediction.js";
import PollVote from "../models/PollVote.js";
import ChatMessage from "../models/ChatMessage.js";
import {
  buildMatchSnapshot,
  PREDICTION_BUCKETS,
} from "../services/cricketUtils.js";
import {
  getLeaderboardPayload,
  matchSimulator,
} from "../services/simulator.js";
import { answerMatchQuestion, factCheckChatMessage, moderateChatMessage } from "../services/ai.js";
import { chatRateLimiter, verifyRateLimiter } from "../services/rateLimit.js";
import { realtimeBus } from "../services/pubsub.js";
import { optionalAuth, requireAuth, requireRole } from "../middleware/auth.js";

const router = Router();
const VALID_REACTIONS = new Set(["clap", "fire", "six", "wicket"]);
const reactionCountsByMatch = new Map();

function getReactionCounts(matchId) {
  if (!reactionCountsByMatch.has(matchId)) {
    reactionCountsByMatch.set(matchId, { clap: 0, fire: 0, six: 0, wicket: 0 });
  }
  return { ...reactionCountsByMatch.get(matchId) };
}

// Only the demo is interactive. Older fixture simulations may still be stored.
router.param("id", (_req, res, next, id) => {
  if (id !== "demo") return res.status(404).json({ error: "Match not found" });
  next();
});

router.get("/", async (_req, res, next) => {
  try {
    const match = await matchSimulator.ensureDemoMatch();
    const balls = await Ball.find({
      matchId: match.matchId,
      gameId: match.currentGameId,
    }).sort({ seq: 1 }).lean();
    res.status(200).json({ matches: [buildMatchSnapshot(match.toObject(), balls)] });
  } catch (err) {
    next(err);
  }
});

router.get("/:id/balls", async (req, res, next) => {
  try {
    const match = await Match.findOne({ matchId: req.params.id }).lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const rawSince = req.query.since;
    let query;

    if (rawSince !== undefined && rawSince !== "") {
      const sinceSeq = Number(rawSince);
      if (!Number.isInteger(sinceSeq) || sinceSeq < 0) {
        return res
          .status(400)
          .json({
            error: "Query parameter 'since' must be a non-negative integer",
          });
      }
      query = { matchId: match.matchId, seq: { $gt: sinceSeq } };
    } else {
      query = { matchId: match.matchId, gameId: match.currentGameId };
    }

    const balls = await Ball.find(query).sort({ seq: 1 }).lean();
    return res.status(200).json({ balls });
  } catch (err) {
    return next(err);
  }
});

router.get("/:id/predictions", requireAuth, async (req, res, next) => {
  try {
    const match = await Match.findOne({ matchId: req.params.id }).lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const predictions = await Prediction.find({
      matchId: match.matchId,
      gameId: match.currentGameId,
      userId: req.user.id,
    })
      .sort({ innings: 1, over: 1 })
      .lean();

    return res.status(200).json({ predictions });
  } catch (err) {
    return next(err);
  }
});

router.post("/:id/predictions", requireAuth, async (req, res, next) => {
  try {
    const match = await Match.findOne({ matchId: req.params.id }).lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const { innings, over, bucket, gameId } = req.body ?? {};
    if (gameId != null && gameId !== match.currentGameId) {
      return res
        .status(409)
        .json({ error: "A new game has started. Pick an over in this game." });
    }
    const parsedInnings = Number(innings);
    const parsedOver = Number(over);

    if (![1, 2].includes(parsedInnings)) {
      return res.status(400).json({ error: "Innings must be 1 or 2" });
    }

    if (
      !Number.isInteger(parsedOver) ||
      parsedOver < 1 ||
      parsedOver > match.maxOvers
    ) {
      return res
        .status(400)
        .json({
          error: `Over must be an integer between 1 and ${match.maxOvers}`,
        });
    }

    if (!PREDICTION_BUCKETS.includes(bucket)) {
      return res
        .status(400)
        .json({ error: 'Bucket must be one of "0-5", "6-10", or "11+"' });
    }

    if (match.status === "completed") {
      return res.status(409).json({
        error: "This game has ended. Wait a few seconds for the next game.",
      });
    }

    if (parsedInnings < match.innings) {
      return res.status(409).json({
        error: `Innings ${parsedInnings} is already completed and locked`,
      });
    }

    // Lock target over as soon as its very first delivery (including wide/noball) is recorded
    const overHasStarted = await Ball.exists({
      matchId: match.matchId,
      gameId: match.currentGameId,
      innings: parsedInnings,
      over: parsedOver,
    });

    if (overHasStarted) {
      return res.status(409).json({
        error: `Innings ${parsedInnings}, Over ${parsedOver} is locked because its first delivery has already occurred`,
      });
    }

    const prediction = await Prediction.create({
      matchId: match.matchId,
      gameId: match.currentGameId,
      userId: req.user.id,
      userName: req.user.name,
      innings: parsedInnings,
      over: parsedOver,
      bucket,
    });

    return res.status(201).json({ prediction });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({
        error: "You already submitted a prediction for this over",
      });
    }
    return next(err);
  }
});

router.get("/:id/leaderboard", optionalAuth, async (req, res, next) => {
  try {
    const match = await Match.findOne({ matchId: req.params.id }).lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const payload = await getLeaderboardPayload(
      match.matchId,
      req.user?.id || null,
    );

    let myPredictions = [];
    if (req.user) {
      myPredictions = await Prediction.find({
        matchId: match.matchId,
        gameId: match.currentGameId,
        userId: req.user.id,
      })
        .sort({ innings: 1, over: 1 })
        .lean();
    }

    let fanStats = null;
    if (req.user) {
      // Derive achievements from settled picks, including games before this feature.
      const calls = await Prediction.find({
        matchId: match.matchId,
        userId: req.user.id,
        settled: true,
      })
        .select("pointsAwarded actualBucket settledAt innings over gameId")
        .sort({ settledAt: -1, _id: -1 })
        .lean();
      let current = 0,
        best = 0,
        run = 0;
      let boundaryHunter = false;
      for (const [i, call] of calls.entries()) {
        run = call.pointsAwarded === 10 ? run + 1 : 0;
        if (i === current && run) current++;
        best = Math.max(best, run);
        if (run && call.actualBucket === "11+") boundaryHunter = true;
      }
      fanStats = {
        streak: current,
        best,
        boundaryHunter,
        lastCall: calls[0] || null,
      };
    }
    return res
      .status(200)
      .json({
        ...payload,
        myPredictions,
        fanStats,
        gameId: match.currentGameId,
      });
  } catch (err) {
    return next(err);
  }
});

async function pollTotals(match) {
  const filter = { matchId: match.matchId, gameId: match.currentGameId };
  const grouped = await PollVote.aggregate([
    { $match: filter },
    { $group: { _id: "$team", votes: { $sum: 1 } } },
  ]);
  const counts = { [match.teamA.shortName]: 0, [match.teamB.shortName]: 0 };
  for (const row of grouped) counts[row._id] = row.votes;
  return {
    ...filter,
    counts,
    total: grouped.reduce((n, row) => n + row.votes, 0),
  };
}

router.get("/:id/poll", optionalAuth, async (req, res, next) => {
  try {
    const match = await Match.findOne({ matchId: req.params.id }).lean();
    if (!match) return res.status(404).json({ error: "Match not found" });
    const myVote =
      req.user &&
      (await PollVote.findOne({
        matchId: match.matchId,
        gameId: match.currentGameId,
        userId: req.user.id,
      }).lean());
    res.json({ ...(await pollTotals(match)), myVote: myVote?.team || null });
  } catch (err) {
    next(err);
  }
});

router.post("/:id/poll", requireAuth, async (req, res, next) => {
  try {
    const match = await Match.findOne({ matchId: req.params.id }).lean();
    if (!match) return res.status(404).json({ error: "Match not found" });
    const { gameId, team } = req.body || {};
    if (gameId !== match.currentGameId || match.status === "completed") {
      return res
        .status(409)
        .json({ error: "Voting has closed for this game." });
    }
    if (![match.teamA.shortName, match.teamB.shortName].includes(team)) {
      return res.status(400).json({ error: "Choose a team in this match." });
    }
    await PollVote.create({
      matchId: match.matchId,
      gameId,
      userId: req.user.id,
      team,
    });
    const poll = await pollTotals(match);
    await realtimeBus.publish({ type: "poll", ...poll });
    res.status(201).json({ ...poll, myVote: team });
  } catch (err) {
    if (err.code === 11000)
      return res
        .status(409)
        .json({ error: "You have already voted in this game." });
    next(err);
  }
});

router.get("/:id/chat", async (req, res, next) => {
  try {
    const match = await Match.findOne({ matchId: req.params.id }).lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const recent = await ChatMessage.find({ matchId: match.matchId })
      .sort({ createdAt: -1 })
      .limit(80)
      .lean();

    return res.status(200).json({ messages: recent.reverse() });
  } catch (err) {
    return next(err);
  }
});

router.post("/:id/chat", requireAuth, async (req, res, next) => {
  try {
    const match = await Match.findOne({ matchId: req.params.id }).lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const rawText = req.body?.text;
    if (typeof rawText !== "string") {
      return res.status(400).json({ error: "Chat message text is required" });
    }

    const trimmedText = rawText.trim();
    if (trimmedText.length === 0 || trimmedText.length > 300) {
      return res
        .status(400)
        .json({ error: "Message must be between 1 and 300 characters" });
    }

    // Fast pre-check before calling Gemini moderation
    const preCheck = chatRateLimiter.canSend(req.user.id);
    if (!preCheck.allowed) {
      res.set("Retry-After", String(preCheck.retryAfterSec));
      return res.status(429).json({
        error: "Rate limit exceeded: max 5 messages per 10 seconds",
      });
    }

    const moderation = await moderateChatMessage(trimmedText);
    if (!moderation.allowed) {
      return res.status(422).json({
        error: moderation.reason || "Message rejected by moderation policy",
      });
    }

    // Atomic slot consumption prevents concurrent bursts from exceeding 5/10s
    const slot = chatRateLimiter.tryConsume(req.user.id);
    if (!slot.allowed) {
      res.set("Retry-After", String(slot.retryAfterSec));
      return res.status(429).json({
        error: "Rate limit exceeded: max 5 messages per 10 seconds",
      });
    }

    const savedMessage = (
      await ChatMessage.create({
        matchId: match.matchId,
        gameId: match.currentGameId,
        userId: req.user.id,
        userName: req.user.name,
        userRole: req.user.role,
        text: trimmedText,
      })
    ).toObject();

    await realtimeBus.publish({
      type: "chat",
      matchId: match.matchId,
      message: savedMessage,
    });

    return res.status(201).json({ message: savedMessage });
  } catch (err) {
    return next(err);
  }
});

router.post(
  "/:id/chat/:messageId/fact-check",
  optionalAuth,
  async (req, res, next) => {
    try {
      const { id: matchId, messageId } = req.params;
      if (!/^[0-9a-f]{24}$/i.test(messageId))
        return res.status(400).json({ error: "Invalid message ID" });
      const filter = { _id: messageId, matchId };
      const [match, message] = await Promise.all([
        Match.findOne({ matchId }).lean(),
        ChatMessage.findOne(filter).lean(),
      ]);
      if (!match || !message)
        return res.status(404).json({ error: "Match or message not found" });
      // A receipt is an immutable snapshot. A second tap never spends model quota.
      if (message.factCheck)
        return res.json({ messageId, factCheck: message.factCheck });
      const slot = verifyRateLimiter.tryConsume(req.user?.id || req.ip);
      if (!slot.allowed) {
        res.set("Retry-After", String(slot.retryAfterSec));
        return res
          .status(429)
          .json({
            error: "Please wait a moment before checking another message.",
          });
      }
      const balls = await Ball.find({ matchId, gameId: message.gameId })
        .sort({ seq: 1 })
        .lean();
      const result = await factCheckChatMessage(match, balls, message.text);
      const factCheck = {
        ...result,
        checkedAt: new Date(),
        checkedAtSeq: balls.at(-1)?.seq ?? 0,
        checkedBy: req.user?.name || "Visitor",
      };
      const saved = await ChatMessage.findOneAndUpdate(
        { ...filter, factCheck: null },
        { $set: { factCheck } },
        { new: true, runValidators: true },
      ).lean();
      if (saved)
        await realtimeBus.publish({
          type: "chat_fact_check",
          matchId,
          messageId,
          factCheck: saved.factCheck,
        });
      const receipt = saved ?? (await ChatMessage.findOne(filter).lean());
      if (!receipt) return res.status(404).json({ error: "Message not found" });
      res.json({ messageId, factCheck: receipt.factCheck });
    } catch (err) {
      next(err);
    }
  },
);

router.post("/:id/ask", async (req, res, next) => {
  try {
    const match = await Match.findOne({ matchId: req.params.id }).lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const rawQuestion = req.body?.question;
    if (typeof rawQuestion !== "string" || rawQuestion.trim().length < 2) {
      return res
        .status(400)
        .json({ error: "Please enter a question (at least 2 characters)" });
    }

    const question = rawQuestion.trim();
    if (question.length > 300) {
      return res
        .status(400)
        .json({ error: "Question cannot exceed 300 characters" });
    }

    const balls = await Ball.find({
      matchId: match.matchId,
      gameId: match.currentGameId,
    })
      .sort({ seq: 1 })
      .lean();

    const answer = await answerMatchQuestion(match, balls, question);
    return res.status(200).json({ answer });
  } catch (err) {
    return next(err);
  }
});

router.get("/:id/reactions", async (req, res, next) => {
  try {
    const match = await Match.findOne({ matchId: req.params.id }).lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }
    return res.status(200).json({ counts: getReactionCounts(match.matchId) });
  } catch (err) {
    return next(err);
  }
});

router.post("/:id/reactions", async (req, res, next) => {
  try {
    const match = await Match.findOne({ matchId: req.params.id }).lean();
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const kind = String(req.body?.kind || "").trim();
    if (!VALID_REACTIONS.has(kind)) {
      return res.status(400).json({ error: "Invalid reaction kind" });
    }

    const current = getReactionCounts(match.matchId);
    current[kind] = (current[kind] || 0) + 1;
    reactionCountsByMatch.set(match.matchId, current);

    await realtimeBus.publish({
      type: "reaction",
      matchId: match.matchId,
      kind,
      counts: current,
    });

    return res.status(200).json({ kind, counts: current });
  } catch (err) {
    return next(err);
  }
});

router.post(
  "/:id/simulate",
  requireAuth,
  requireRole("admin"),
  async (req, res, next) => {
    try {
      const match = await Match.findOne({ matchId: req.params.id }).lean();
      if (!match) {
        return res.status(404).json({ error: "Match not found" });
      }

      const action = req.body?.action || "step";
      const intervalMs = req.body?.intervalMs;
      const result = await matchSimulator.control(match.matchId, action, {
        intervalMs,
      });

      return res.status(200).json(result);
    } catch (err) {
      return next(err);
    }
  },
);

export default router;
