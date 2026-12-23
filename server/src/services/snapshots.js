import { gzipSync, gunzipSync } from "node:zlib";
import { get, put } from "@vercel/blob";
import mongoose from "mongoose";
import Ball from "../models/Ball.js";
import ChatMessage from "../models/ChatMessage.js";
import LeaderboardEntry from "../models/LeaderboardEntry.js";
import Match from "../models/Match.js";
import PollVote from "../models/PollVote.js";
import Prediction from "../models/Prediction.js";
import User from "../models/User.js";
import { matchSimulator } from "./simulator.js";

const models = [Match, User, Ball, Prediction, ChatMessage, LeaderboardEntry, PollVote];
const file = "krikbuzz/state-v1.bson.gz";
const { serialize, deserialize } = mongoose.mongo.BSON;
let etag;
let queue = Promise.resolve();

// Never take a snapshot mid-delivery. Retain the games needed by chat receipts
// and a recent window for reconnects, without archiving every simulated game.
export async function packState() {
  const match = await Match.findOne({ matchId: "demo" }).lean();
  const chat = await ChatMessage.find().sort({ createdAt: -1 }).limit(80).lean();
  const games = [...new Set([match.currentGameId, ...chat.map(m => m.gameId)])];
  const state = {
    Match: [match],
    ChatMessage: chat,
    Ball: await Ball.find({ $or: [
      { gameId: { $in: games } }, { seq: { $gt: match.latestSeq - 500 } },
    ] }).lean(),
    User: await User.find().select("+passwordHash").lean(),
    Prediction: await Prediction.find().lean(),
    PollVote: await PollVote.find({ gameId: match.currentGameId }).lean(),
    LeaderboardEntry: await LeaderboardEntry.find().lean(),
  };
  return gzipSync(serialize(state), { level: 2 });
}

export async function unpackState(bytes) {
  const state = deserialize(gunzipSync(bytes));
  if (state.Match?.[0]?.matchId !== "demo" ||
      !models.every(model => Array.isArray(state[model.modelName]))) {
    throw new Error("Invalid match backup");
  }
  for (const model of models) {
    const docs = state[model.modelName];
    if (docs.length) await model.collection.insertMany(docs);
  }
}

export async function restoreSnapshot() {
  const saved = await get(file, {
    access: "private", useCache: false, abortSignal: AbortSignal.timeout(20000),
  });
  if (!saved) return false;
  if (saved.statusCode !== 200) throw new Error("Could not read backup");
  await unpackState(Buffer.from(await new Response(saved.stream).arrayBuffer()));
  etag = saved.blob.etag;
  console.log("Private backup restored");
  return true;
}

export function saveSnapshot() {
  queue = queue.then(async () => {
    const body = await matchSimulator.enqueue(packState);
    const result = await put(file, body, {
      access: "private", addRandomSuffix: false, contentType: "application/gzip",
      allowOverwrite: Boolean(etag), ifMatch: etag, abortSignal: AbortSignal.timeout(15000),
    });
    etag = result.etag;
    console.log("Private backup saved");
  }).catch(err => console.error("Backup failed", err.name));
  return queue;
}
